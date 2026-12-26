package engine

import (
	"maps"
	"math/rand/v2"
	"slices"
	"time"
)

// The sparring bot looks a few plies ahead with alpha-beta search. It knows the
// rules and nothing else: material, the safety of its citadel and quick wins.

const (
	winScore = 100000
	// The bot stops deepening once this much time has passed.
	botBudget = 1200 * time.Millisecond
	botDepth  = 3
	// A cast empties the charge, so the bot spends it only when it gains more than this.
	abilityCost = 8
)

// pieceValue is what a destructible piece is worth. Prisms always reflect,
// sources block, and a core is the game itself, so none of them count here.
var pieceValue = map[Role]int{Mirror: 30, Shield: 20}

type searcher struct {
	deadline time.Time
	stopped  bool
	nodes    int
}

// BotMove picks a move for side at ply. It never changes the match.
func (g *Game) BotMove(ply int, side Side, random *rand.Rand) (Action, error) {
	if err := g.checkTurn(ply, side); err != nil {
		return Action{}, err
	}
	return g.botMove(random, time.Now().Add(botBudget), botDepth)
}

func (g *Game) botMove(random *rand.Rand, deadline time.Time, depth int) (Action, error) {
	moves := g.legal()
	if len(moves) == 0 {
		return Action{}, ErrFinished
	}
	s := &searcher{deadline: deadline}
	// Each depth that finishes in time replaces the previous answer. Moves that
	// scored best last time are searched first, so the window closes early.
	var best []Action
	scores := make(map[Action]int, len(moves))
	for d := 1; d <= depth; d++ {
		slices.SortStableFunc(moves, func(x, y Action) int { return scores[y] - scores[x] })
		top, choice := -2*winScore, []Action(nil)
		for _, a := range moves {
			score, ok := s.root(g, a, d, top-1)
			if !ok {
				break
			}
			scores[a] = score
			if score > top {
				top, choice = score, []Action{a}
			} else if score == top {
				choice = append(choice, a)
			}
		}
		if s.stopped {
			break
		}
		best = choice
		if top >= winScore-depth {
			break
		}
	}
	if len(best) == 0 {
		best = moves
	}
	if random == nil {
		return best[0], nil
	}
	return best[random.IntN(len(best))], nil
}

// root scores one move of the real position. Only here repetition matters,
// since the match counts positions it has actually reached.
// Scores at or below alpha are only bounds: such a move is not among the best.
func (s *searcher) root(g *Game, a Action, depth, alpha int) (int, bool) {
	trial := Game{side: g.side, units: slices.Clone(g.units), positions: g.positions, powers: g.powers}
	trial.resolve(a)
	switch {
	case trial.winner == g.side:
		return winScore, true
	case trial.winner != "":
		return -winScore, true
	case trial.draw:
		return 0, true
	}
	// A cairn or roots last through the enemy reply, and a ready enemy ability may strike
	// in it, so that ply follows the full rules.
	var fx *powers
	if trial.powers.raised != [2]bool{} || trial.powers.rooted != [2]string{} || trial.ready(trial.side) {
		fx = &trial.powers
	}
	cost := 0
	if isAbility(a.Kind) {
		cost = abilityCost
	}
	score := -s.search(trial.units, trial.side, depth-1, -2*winScore, -(alpha + cost), 1, fx)
	return score - cost, !s.stopped
}

// search returns the value of the position for side, the side to move.
// fx carries standing cairns and roots into this ply only. Deeper plies ignore effects.
func (s *searcher) search(units []Unit, side Side, depth, alpha, beta, ply int, fx *powers) int {
	s.nodes++
	if s.nodes&1023 == 0 && time.Now().After(s.deadline) {
		s.stopped = true
	}
	if s.stopped {
		return 0
	}
	trial := Game{side: side, units: units}
	if fx != nil {
		trial.powers = *fx
	}
	moves := trial.plainMoves()
	if fx != nil {
		moves = trial.legal()
	}
	if len(moves) == 0 {
		return 0
	}
	if depth == 0 {
		// One more look for a winning shot, so a leaf never hides a loss.
		buf := make([]Unit, len(units))
		for _, a := range moves {
			copy(buf, units)
			if _, winner := s.apply(buf[:len(units)], side, a, fx); winner == side {
				return winScore - ply
			}
		}
		return evaluate(units, side)
	}
	type child struct {
		units []Unit
		score int
	}
	children := make([]child, 0, len(moves))
	for _, a := range moves {
		next, winner := s.apply(slices.Clone(units), side, a, fx)
		switch winner {
		case side:
			return winScore - ply
		case side.Other():
			children = append(children, child{nil, -winScore + ply})
			continue
		}
		children = append(children, child{next, evaluate(next, side)})
	}
	// Captures first: alpha-beta cuts more when good moves come early.
	slices.SortStableFunc(children, func(x, y child) int { return y.score - x.score })
	best := -2 * winScore
	for _, c := range children {
		score := c.score
		if c.units != nil {
			score = -s.search(c.units, side.Other(), depth-1, -beta, -alpha, ply+1, nil)
		}
		if score > best {
			best = score
		}
		if best > alpha {
			alpha = best
		}
		if alpha >= beta || s.stopped {
			break
		}
	}
	return best
}

// evaluate counts material and the cover around each citadel for side.
func evaluate(units []Unit, side Side) int {
	var board [Size * Size]*Unit
	for i := range units {
		board[units[i].At.index()] = &units[i]
	}
	score := 0
	for _, u := range units {
		value := pieceValue[u.Role]
		if u.Role == Core {
			// Friendly pieces next to the citadel shield it from beams.
			for dy := -1; dy <= 1; dy++ {
				for dx := -1; dx <= 1; dx++ {
					c := u.At.add(Cell{dx, dy})
					if c.valid() && c != u.At {
						if v := board[c.index()]; v != nil && v.Side == u.Side {
							value += 3
						}
					}
				}
			}
		}
		if u.Side == side {
			score += value
		} else {
			score -= value
		}
	}
	return score
}

// quickFire plays a legal action in place and fires side's source. It returns
// the winner, if any. The destroyed piece is marked with an empty ID.
func quickFire(units []Unit, side Side, a Action) Side {
	var board [Size * Size]int
	for i := range board {
		board[i] = -1
	}
	for i, u := range units {
		if u.ID != "" {
			board[u.At.index()] = i
		}
	}
	for i := range units {
		u := &units[i]
		if u.ID != a.Unit {
			continue
		}
		switch a.Kind {
		case "left":
			u.Facing = (u.Facing + 3) % 4
		case "right":
			u.Facing = (u.Facing + 1) % 4
		case "step", "swap":
			from := u.At
			if j := board[a.To]; j >= 0 {
				units[j].At = from
				board[from.index()] = j
			} else {
				board[from.index()] = -1
			}
			u.At = Cell{a.To % Size, a.To / Size}
			board[a.To] = i
		}
		break
	}
	var pos, dir Cell
	for _, u := range units {
		if u.ID != "" && u.Side == side && u.Role == Source {
			pos, dir = u.At, cardinal[u.Facing]
			break
		}
	}
	var seen [Size * Size][4]bool
	for {
		pos = pos.add(dir)
		if !pos.valid() {
			return ""
		}
		j := board[pos.index()]
		if j < 0 {
			continue
		}
		heading := 0
		for k, c := range cardinal {
			if c == dir {
				heading = k
			}
		}
		if seen[pos.index()][heading] {
			return ""
		}
		seen[pos.index()][heading] = true
		u := &units[j]
		switch u.Role {
		case Source:
			return ""
		case Shield:
			if dot(dir, cardinal[u.Facing]) == -1 {
				return ""
			}
		case Prism, Mirror:
			normal := diagonal[u.Facing]
			d := dot(dir, normal)
			if u.Role == Prism || d < 0 {
				dir = Cell{dir[0] - d*normal[0], dir[1] - d*normal[1]}
				continue
			}
		}
		u.ID = ""
		if u.Role == Core {
			return u.Side.Other()
		}
		return ""
	}
}

// apply plays a plain move on units it may change. With standing effects it follows the
// full rules, otherwise the fast path.
func (s *searcher) apply(units []Unit, side Side, a Action, fx *powers) ([]Unit, Side) {
	if fx == nil {
		winner := quickFire(units, side, a)
		return compact(units), winner
	}
	g := Game{side: side, units: units, powers: *fx}
	g.fire(a)
	return g.units, g.winner
}

// compact drops the piece quickFire destroyed.
func compact(units []Unit) []Unit {
	return slices.DeleteFunc(units, func(u Unit) bool { return u.ID == "" })
}

// Clone copies the match, so a slow search can run without holding its lock.
func (g *Game) Clone() *Game {
	c := *g
	c.units = slices.Clone(g.units)
	c.history = slices.Clone(g.history)
	c.positions = maps.Clone(g.positions)
	return &c
}

// The bot takes a draw when its best line leaves it at least a shield down.
const drawMargin = 20

// BotAcceptsDraw says whether side, to move at ply, would rather draw.
func (g *Game) BotAcceptsDraw(ply int, side Side) (bool, error) {
	if err := g.checkTurn(ply, side); err != nil {
		return false, err
	}
	s := &searcher{deadline: time.Now().Add(botBudget)}
	top := -2 * winScore
	for _, a := range g.plainMoves() {
		score, ok := s.root(g, a, 2, top-1)
		if !ok {
			return false, nil
		}
		top = max(top, score)
	}
	return top <= -drawMargin, nil
}
