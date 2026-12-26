package engine

import (
	"errors"
	"math/rand/v2"
	"strconv"
)

var ErrFormation = errors.New("invalid starting formation")

func opposing(army []Unit) []Unit {
	out := make([]Unit, len(army))
	for i, u := range army {
		u.ID = string(Orcs) + strconv.Itoa(i)
		u.Side = Orcs
		u.At = Cell{Size - 1 - u.At[0], Size - 1 - u.At[1]}
		u.Facing = (u.Facing + 2) % 4
		out[i] = u
	}
	return out
}

func symmetric(army []Unit) *Game { return start(army, opposing(army)) }

func start(human, orc []Unit) *Game {
	g := &Game{side: Humans, positions: make(map[string]int)}
	for i := range human {
		g.units = append(g.units, human[i], orc[i])
	}
	g.positions[g.key()] = 1
	return g
}

// ValidateArmy checks a single private submission. The result never depends on
// the other player's placement, so validation cannot reveal their positions.
func ValidateArmy(side Side, units []Unit) error {
	base := classic()
	if side == Orcs {
		base = opposing(base)
	} else if side != Humans {
		return ErrFormation
	}
	if len(units) != len(base) {
		return ErrFormation
	}
	ids := make(map[string]Role)
	for _, u := range base {
		ids[u.ID] = u.Role
	}
	used := [Size * Size]bool{}
	for _, u := range units {
		role, ok := ids[u.ID]
		if !ok || u.Side != side || u.Role != role || !u.At.valid() || used[u.At.index()] || u.Facing < 0 || u.Facing > 3 {
			return ErrFormation
		}
		delete(ids, u.ID)
		used[u.At.index()] = true
		depth := u.At[1]
		if side == Orcs {
			depth = Size - 1 - depth
		}
		if depth >= Size/2 || role == Core && depth >= 2 {
			return ErrFormation
		}
		if role == Source && (u.At != base[0].At || u.Facing/2 != base[0].Facing/2) {
			return ErrFormation
		}
	}
	return nil
}

func NewTactical(human, orc []Unit) (*Game, error) {
	if ValidateArmy(Humans, human) != nil || ValidateArmy(Orcs, orc) != nil {
		return nil, ErrFormation
	}
	return start(human, orc), nil
}

// NewRandom keeps an open approach along one flank. Both opening beams
// reach the opposite forward shield by way of two working reflectors.
func NewRandom() *Game {
	for {
		army := classic()
		x, y := 3+rand.IntN(4), rand.IntN(2)
		flank := -1
		if y == 1 && rand.IntN(2) == 1 {
			flank = 1
		}
		army[1].At = Cell{x, y}
		army[2].At = Cell{x, y + 1}
		army[3].At = Cell{x + flank, y}
		if flank == 1 {
			army[3].Facing = 1
		}

		row := y + 2 + rand.IntN(Size/2-y-2)
		column := Size - 1 - x
		army[4].At = Cell{0, row}
		army[5].At = Cell{column, row}
		// Reserve the first beam and its rotated counterpart on our half.
		var pool []Cell
		for j := 0; j < Size/2; j++ {
			for i := 0; i < Size; i++ {
				if i == 0 && j <= row || j == row && i <= column || i == column && j >= row || i == x && j >= y {
					continue
				}
				if j == y && (i-x)*flank <= 1 {
					continue
				}
				pool = append(pool, Cell{i, j})
			}
		}
		rand.Shuffle(len(pool), func(i, j int) { pool[i], pool[j] = pool[j], pool[i] })
		for i := 6; i < len(army); i++ {
			army[i].At = pool[i-6]
			army[i].Facing = rand.IntN(4)
		}
		g := symmetric(army)
		if g.safeOpening() {
			return g
		}
	}
}

// A half-turn swaps the armies, so simulating every human move also
// covers the same moves for the orcs, including self-inflicted losses.
func (g *Game) safeOpening() bool {
	for _, a := range g.legal() {
		trial := Game{side: g.side, units: append([]Unit(nil), g.units...)}
		trial.fire(a)
		if trial.winner != "" {
			return false
		}
	}
	return true
}

func Draft(side Side) []Unit {
	g := NewRandom()
	var draft []Unit
	for _, u := range g.units {
		if u.Side == side {
			draft = append(draft, u)
		}
	}
	return draft
}

// NewVaried is the classic formation with a small change, so the rounds of a
// series do not all start alike. Both armies stay mirror images of each other.
func NewVaried() *Game {
	for {
		army := classic()
		if rand.IntN(2) == 1 {
			// The cannon keeps its corner: its two firing directions run along the edges from there.
			for i := range army {
				u := &army[i]
				if u.Role == Source {
					continue
				}
				u.At[0] = Size - 1 - u.At[0]
				if u.Role == Mirror || u.Role == Prism {
					u.Facing = 3 - u.Facing
				} else {
					u.Facing = (4 - u.Facing) % 4
				}
			}
		}
		occupied := map[Cell]bool{}
		for _, u := range army {
			occupied[u.At] = true
		}
		// Two reflectors behind the front line step one tile, one may also turn.
		moved := 0
		for _, i := range rand.Perm(7)[:2] {
			u := &army[6+i]
			d := Cell{rand.IntN(3) - 1, rand.IntN(3) - 1}
			c := u.At.add(d)
			if d == (Cell{}) || !c.valid() || c[1] >= Size/2 || occupied[c] {
				continue
			}
			delete(occupied, u.At)
			occupied[c] = true
			u.At = c
			if rand.IntN(2) == 1 {
				u.Facing = (u.Facing + 1 + 2*rand.IntN(2)) % 4
			}
			moved++
		}
		g := symmetric(army)
		if moved > 0 && g.safeOpening() {
			return g
		}
	}
}
