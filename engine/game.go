// Package engine owns White Pass match rules. It has no transport or rendering dependencies.
package engine

import (
	"errors"
	"strconv"
	"strings"
)

const Size = 10

type Side string

const (
	Humans Side = "human"
	Orcs   Side = "orc"
)

func (s Side) Other() Side {
	if s == Humans {
		return Orcs
	}
	return Humans
}

type Role string

const (
	Source Role = "source"
	Core   Role = "core"
	Mirror Role = "mirror"
	Shield Role = "shield"
	Prism  Role = "prism"
)

type Cell [2]int

func (c Cell) valid() bool     { return c[0] >= 0 && c[0] < Size && c[1] >= 0 && c[1] < Size }
func (c Cell) add(d Cell) Cell { return Cell{c[0] + d[0], c[1] + d[1]} }

type Unit struct {
	ID   string `json:"id"`
	Side Side   `json:"side"`
	Role Role   `json:"role"`
	At   Cell   `json:"at"`
	// Clockwise from N for sources and shields, NE for diagonal mirrors.
	Facing int `json:"facing"`
}
type Action struct {
	Unit string `json:"unit"`
	Kind string `json:"kind"`
	// Index of the destination tile, row-major from A1. -1 for rotation.
	To int `json:"to"`
	// Race abilities: the direction of a rotation, and the second piece of a recalibration.
	Spin      string `json:"spin,omitempty"`
	Other     string `json:"other,omitempty"`
	OtherSpin string `json:"otherSpin,omitempty"`
}
type Shot struct {
	Path   [][2]float64 `json:"points"`
	End    string       `json:"end"`
	Target string       `json:"target,omitempty"`
}
type Turn struct {
	Side   Side   `json:"side"`
	Action Action `json:"action"`
	From   Cell   `json:"from"`
	Shot   Shot   `json:"shot"`
}
type Game struct {
	units     []Unit
	side      Side
	history   []Turn
	winner    Side
	draw      bool
	positions map[string]int
	powers    powers
}
type State struct {
	Side   Side     `json:"side"`
	Units  []Unit   `json:"units"`
	Ply    int      `json:"ply"`
	Winner Side     `json:"winner,omitempty"`
	Draw   bool     `json:"draw"`
	Legal  []Action `json:"legal"`
	Last   *Turn    `json:"last,omitempty"`
	// Race abilities, present only when the match was created with races.
	Abilities []AbilityState `json:"abilities,omitempty"`
	Effects   *Effects       `json:"effects,omitempty"`
}

func (g *Game) State() State {
	s := State{Side: g.side, Units: append([]Unit(nil), g.units...), Ply: len(g.history), Winner: g.winner, Draw: g.draw, Legal: g.legal()}
	s.Abilities, s.Effects = g.abilityState()
	if s.Ply > 0 {
		last := g.history[s.Ply-1]
		last.Shot.Path = append([][2]float64{}, last.Shot.Path...)
		s.Last = &last
	}
	return s
}

func New() *Game {
	return symmetric(classic())
}

func classic() []Unit {
	var army []Unit
	for i, p := range []struct {
		role    Role
		x, y, f int
	}{
		{Source, 0, 0, 0}, {Core, 4, 0, 0}, {Shield, 4, 1, 0}, {Shield, 3, 0, 3},
		{Mirror, 0, 3, 1}, {Mirror, 5, 3, 3}, {Mirror, 2, 1, 0}, {Mirror, 8, 1, 3},
		{Mirror, 7, 2, 1}, {Mirror, 2, 4, 2}, {Mirror, 6, 4, 3}, {Prism, 1, 2, 0}, {Prism, 3, 2, 1},
	} {
		army = append(army, Unit{ID: string(Humans) + strconv.Itoa(i), Side: Humans, Role: p.role, At: Cell{p.x, p.y}, Facing: p.f})
	}
	return army
}
func (g *Game) board() [Size * Size]*Unit {
	var cells [Size * Size]*Unit
	for i := range g.units {
		u := &g.units[i]
		cells[u.At.index()] = u
	}
	return cells
}
func (c Cell) index() int { return c[0] + Size*c[1] }

// Identical pieces of the same side are interchangeable for repetition.
func (g *Game) key() string {
	var b strings.Builder
	b.WriteString(string(g.side))
	for _, u := range g.board() {
		b.WriteByte('|')
		if u == nil {
			continue
		}
		f := u.Facing
		if u.Role == Core {
			f = 0
		}
		if u.Role == Prism {
			f %= 2
		}
		b.WriteString(string(u.Side) + string(u.Role) + strconv.Itoa(f))
	}
	b.WriteString(g.powerKey())
	return b.String()
}

func (g *Game) legal() []Action {
	return append(g.plainMoves(), g.abilityActions()...)
}

// plainMoves are steps, swaps and rotations, without race abilities.
func (g *Game) plainMoves() []Action {
	moves := []Action{}
	if g.winner != "" || g.draw {
		return moves
	}
	board := g.board()
	for _, u := range g.units {
		// Roots hold a piece in place for one turn: no move, rotation or swap.
		if u.Side != g.side || g.rooted(u.ID) {
			continue
		}
		if u.Role == Source {
			kind := "right"
			if u.Facing%2 != 0 {
				kind = "left"
			}
			moves = append(moves, Action{Unit: u.ID, Kind: kind, To: -1})
			continue
		}
		if u.Role != Core {
			moves = append(moves, Action{Unit: u.ID, Kind: "left", To: -1}, Action{Unit: u.ID, Kind: "right", To: -1})
		}
		for dy := -1; dy <= 1; dy++ {
			for dx := -1; dx <= 1; dx++ {
				c := u.At.add(Cell{dx, dy})
				if !c.valid() || c == u.At {
					continue
				}
				v := board[c.index()]
				if v == nil {
					if !g.cairnAt(c) {
						moves = append(moves, Action{Unit: u.ID, Kind: "step", To: c.index()})
					}
				} else if u.Role == Prism && (v.Role == Shield || v.Role == Mirror) && !g.rooted(v.ID) {
					moves = append(moves, Action{Unit: u.ID, Kind: "swap", To: c.index()})
				}
			}
		}
	}
	return moves
}

var (
	ErrFinished = errors.New("match finished")
	ErrConflict = errors.New("stale turn or wrong side")
	ErrIllegal  = errors.New("illegal action")
)

func (g *Game) checkTurn(ply int, side Side) error {
	if g.winner != "" || g.draw {
		return ErrFinished
	}
	if side != g.side || ply != len(g.history) {
		return ErrConflict
	}
	return nil
}

// Play validates the whole command before changing any state.
func (g *Game) Play(ply int, side Side, a Action) error {
	if err := g.checkTurn(ply, side); err != nil {
		return err
	}
	a = canonical(a)
	found := false
	for _, legal := range g.legal() {
		if a == legal {
			found = true
			break
		}
	}
	if !found {
		return ErrIllegal
	}
	t := g.resolve(a)
	g.history = append(g.history, t)
	g.positions[g.key()]++
	return nil
}

func (g *Game) resolve(a Action) Turn {
	t := g.fire(a)
	g.side = g.side.Other()
	g.draw = g.winner == "" && g.positions[g.key()] >= 2
	return t
}

// fire resolves an already validated action without recording history.
func (g *Game) fire(a Action) Turn {
	t := Turn{Side: g.side, Action: a}
	me := slot(g.side)
	// Effects of this side end when its next turn begins.
	g.powers.raised[me], g.powers.rooted[me] = false, ""
	board := g.board()
	for i := range g.units {
		u := &g.units[i]
		if u.ID != a.Unit {
			continue
		}
		t.From = u.At
		switch a.Kind {
		case "left", "right":
			spin(u, a.Kind)
		case Howl:
			spin(u, a.Spin)
		case Recalibrate:
			spin(u, a.Spin)
		case "step", "swap", Crane:
			if v := board[a.To]; v != nil {
				v.At = u.At
			}
			u.At = Cell{a.To % Size, a.To / Size}
		}
		break
	}
	switch a.Kind {
	case Recalibrate:
		for i := range g.units {
			if g.units[i].ID == a.Other {
				spin(&g.units[i], a.OtherSpin)
			}
		}
	case Cairn:
		t.From = Cell{a.To % Size, a.To / Size}
		g.powers.cairn[me], g.powers.raised[me] = t.From, true
	case Roots:
		g.powers.rooted[me] = a.Unit
	}
	if isAbility(a.Kind) {
		g.powers.charge[me] = 0
	} else if g.powers.charge[me] < AbilityCharge {
		g.powers.charge[me]++
	}
	t.Shot = g.trace()
	if t.Shot.End == "hit" {
		for i, u := range g.units {
			if u.ID == t.Shot.Target {
				if u.Role == Core {
					g.winner = u.Side.Other()
				}
				g.units = append(g.units[:i], g.units[i+1:]...)
				break
			}
		}
	}
	return t
}
func (g *Game) History() []Turn {
	turns := make([]Turn, len(g.history))
	for i, t := range g.history {
		t.Shot.Path = append([][2]float64{}, t.Shot.Path...)
		turns[i] = t
	}
	return turns
}
