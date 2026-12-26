package engine

import (
	"slices"
	"time"
)

// Analysis tools rebuild a position from what a player sees and score every
// legal move with the bot's search. Nothing here changes a running match.

// FromPosition rebuilds a game at ply with side to move. Repetition counts start
// from this position, since a snapshot does not carry earlier positions.
func FromPosition(side Side, ply int, units []Unit, abilities []AbilityState, effects *Effects) *Game {
	g := &Game{side: side, units: slices.Clone(units), history: make([]Turn, ply)}
	for _, a := range abilities {
		i := slot(a.Side)
		g.powers.race[i] = a.Race
		g.powers.charge[i] = a.Charge
	}
	if effects != nil {
		for _, c := range effects.Cairns {
			i := slot(c.Side)
			g.powers.cairn[i], g.powers.raised[i] = c.At, true
		}
		for _, r := range effects.Roots {
			g.powers.rooted[slot(r.Side)] = r.Unit
		}
	}
	g.positions = map[string]int{g.key(): 1}
	return g
}

// Ranked is one legal move with its search score for the side to move.
// Scores near winScore are forced wins, near -winScore forced losses.
type Ranked struct {
	Action Action `json:"action"`
	Score  int    `json:"score"`
	Depth  int    `json:"depth"`
}

// WinScore is the score of a won position, so callers can read Ranked scores.
const WinScore = winScore

// Rank scores every legal move, deepening until budget or maxDepth runs out.
// Each move keeps the score from the deepest search that finished for it.
// It scores quiet positions like the sparring bot, by material.
func (g *Game) Rank(budget time.Duration, maxDepth int) []Ranked {
	moves := g.legal()
	out := make([]Ranked, len(moves))
	for i, a := range moves {
		out[i] = Ranked{Action: a, Score: -2 * winScore}
	}
	s := &searcher{deadline: time.Now().Add(budget)}
	for d := 1; d <= maxDepth && !s.stopped; d++ {
		// Best moves first, as in the bot. Scores stay exact: no root cutoff.
		slices.SortStableFunc(out, func(x, y Ranked) int { return y.Score - x.Score })
		for i := range out {
			score, ok := s.root(g, out[i].Action, d, -2*winScore)
			if !ok {
				break
			}
			out[i].Score, out[i].Depth = score, d
		}
	}
	slices.SortStableFunc(out, func(x, y Ranked) int { return y.Score - x.Score })
	return out
}

// Lane is an empty square where one reflector would bend a side's present beam into
// the enemy citadel. Beam is the direction the beam crosses it now, Out the direction
// it must leave in. Near lists the side's own mirrors and prisms one step away.
type Lane struct {
	At   Cell     `json:"at"`
	Beam Cell     `json:"beam"`
	Out  Cell     `json:"out"`
	Near []string `json:"near,omitempty"`
}

// Lanes lists side's lanes in the current position, along its beam.
// Searching with lanes in the score did not play better than material alone, so they
// are a map for planning, not part of Rank.
func (g *Game) Lanes(side Side) []Lane {
	var board [Size * Size]int
	for i := range board {
		board[i] = -1
	}
	for i, u := range g.units {
		board[u.At.index()] = i
	}
	return lanes(g.units, &board, side)
}

func lanes(units []Unit, board *[Size * Size]int, side Side) []Lane {
	core, source := -1, -1
	for i, u := range units {
		switch {
		case u.Side != side && u.Role == Core:
			core = i
		case u.Side == side && u.Role == Source:
			source = i
		}
	}
	if core < 0 || source < 0 {
		return nil
	}
	// A beam path reversed is still a beam path, so tracing out of the citadel finds
	// every empty square a killing beam must cross, with the direction it would leave by.
	var zone [Size * Size]uint8
	for k := range cardinal {
		walk(units, board, units[core].At, cardinal[k], func(c, dir Cell) {
			zone[c.index()] |= 1 << heading(dir)
		})
	}
	var out []Lane
	var counted [Size * Size]bool
	s := units[source]
	walk(units, board, s.At, cardinal[s.Facing], func(c, dir Cell) {
		z := zone[c.index()]
		if z == 0 || counted[c.index()] {
			return
		}
		for k := range cardinal {
			if z&(1<<k) == 0 || dot(dir, cardinal[k]) != 0 {
				continue
			}
			counted[c.index()] = true
			// The zone was traced out of the citadel, so the killing beam runs the other way.
			back := cardinal[k]
			out = append(out, Lane{At: c, Beam: dir, Out: Cell{-back[0], -back[1]}, Near: reflectorsNear(units, board, c, side)})
			return
		}
	})
	return out
}

// walk follows a beam from start through empty squares, bouncing off reflecting faces,
// and calls visit for each empty square it crosses. It stops at the first other piece.
func walk(units []Unit, board *[Size * Size]int, start, dir Cell, visit func(c, dir Cell)) {
	var seen [Size * Size][4]bool
	pos := start
	for {
		pos = pos.add(dir)
		if !pos.valid() || seen[pos.index()][heading(dir)] {
			return
		}
		seen[pos.index()][heading(dir)] = true
		j := board[pos.index()]
		if j < 0 {
			visit(pos, dir)
			continue
		}
		u := units[j]
		if u.Role != Prism && u.Role != Mirror {
			return
		}
		normal := diagonal[u.Facing]
		d := dot(dir, normal)
		if u.Role == Mirror && d >= 0 {
			return
		}
		dir = Cell{dir[0] - d*normal[0], dir[1] - d*normal[1]}
	}
}

func heading(dir Cell) int {
	for k, c := range cardinal {
		if c == dir {
			return k
		}
	}
	return 0
}

func reflectorsNear(units []Unit, board *[Size * Size]int, c Cell, side Side) []string {
	var ids []string
	for dy := -1; dy <= 1; dy++ {
		for dx := -1; dx <= 1; dx++ {
			n := c.add(Cell{dx, dy})
			if !n.valid() || n == c {
				continue
			}
			if j := board[n.index()]; j >= 0 && units[j].Side == side && (units[j].Role == Mirror || units[j].Role == Prism) {
				ids = append(ids, units[j].ID)
			}
		}
	}
	return ids
}
