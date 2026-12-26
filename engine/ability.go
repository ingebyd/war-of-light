package engine

import (
	"errors"
	"strconv"
	"strings"
)

// AbilityCharge is the number of own turns a side plays before its race ability is ready.
// Using the ability empties the charge and it fills again from zero.
const AbilityCharge = 20

// Race abilities. Each replaces the whole turn of its side, then that side's source fires as usual.
const (
	Recalibrate = "recalibrate" // humans: rotate two different own mirrors, prisms or shields
	Crane       = "crane"       // orcs: carry an own mirror, prism or shield exactly two cells in a straight line
	Roots       = "roots"       // elves: an enemy mirror, prism or shield cannot act during the enemy's next turn
	Cairn       = "cairn"       // undead: a cairn on an empty cell absorbs every beam until the caster's next turn
	Howl        = "howl"        // beastfolk: rotate any enemy mirror, prism or shield
)

var raceAbility = map[string]string{
	"human":  Recalibrate,
	"orc":    Crane,
	"elf":    Roots,
	"undead": Cairn,
	"beast":  Howl,
}

func isAbility(kind string) bool {
	switch kind {
	case Recalibrate, Crane, Roots, Cairn, Howl:
		return true
	}
	return false
}

// powers is a plain value, so copying a Game copies its ability state too.
type powers struct {
	race   [2]string
	charge [2]int
	cairn  [2]Cell
	raised [2]bool
	// rooted[i] is the enemy unit bound by side i.
	rooted [2]string
}

func slot(s Side) int {
	if s == Orcs {
		return 1
	}
	return 0
}

var ErrRace = errors.New("unknown race")

// SetRaces turns on race abilities. Without it a match plays the classic rules.
func (g *Game) SetRaces(races map[Side]string) error {
	if len(g.history) != 0 {
		return ErrConflict
	}
	for side, race := range races {
		if (side != Humans && side != Orcs) || raceAbility[race] == "" {
			return ErrRace
		}
		g.powers.race[slot(side)] = race
	}
	g.positions = map[string]int{g.key(): 1}
	return nil
}

func (g *Game) ready(s Side) bool {
	i := slot(s)
	return g.powers.race[i] != "" && g.powers.charge[i] >= AbilityCharge
}

func (g *Game) rooted(id string) bool {
	return id != "" && (g.powers.rooted[0] == id || g.powers.rooted[1] == id)
}

func (g *Game) cairnAt(c Cell) bool {
	for i := range 2 {
		if g.powers.raised[i] && g.powers.cairn[i] == c {
			return true
		}
	}
	return false
}

// The repetition key knows whether each side is ready and which effects stand, never the exact charge.
func (g *Game) powerKey() string {
	var b strings.Builder
	for i := range 2 {
		b.WriteString("#")
		if g.powers.race[i] != "" && g.powers.charge[i] >= AbilityCharge {
			b.WriteString("R")
		}
		if g.powers.raised[i] {
			b.WriteString("c" + strconv.Itoa(g.powers.cairn[i].index()))
		}
		b.WriteString("r" + g.powers.rooted[i])
	}
	return b.String()
}

// movable pieces are the ones an ability may carry, rotate or bind.
func movable(u Unit) bool { return u.Role == Mirror || u.Role == Prism || u.Role == Shield }

func (g *Game) abilityActions() []Action {
	side := g.side
	if !g.ready(side) {
		return nil
	}
	board := g.board()
	free := func(c Cell) bool { return c.valid() && board[c.index()] == nil && !g.cairnAt(c) }
	var out []Action
	switch raceAbility[g.powers.race[slot(side)]] {
	case Cairn:
		for i := range Size * Size {
			c := Cell{i % Size, i / Size}
			if !free(c) {
				continue
			}
			for _, u := range g.units {
				if u.Side == side && max(abs(u.At[0]-c[0]), abs(u.At[1]-c[1])) <= 2 {
					out = append(out, Action{Kind: Cairn, To: i})
					break
				}
			}
		}
	case Crane:
		for _, u := range g.units {
			if u.Side != side || !movable(u) || g.rooted(u.ID) {
				continue
			}
			for _, d := range append(cardinal[:], diagonal[:]...) {
				c := u.At.add(Cell{2 * d[0], 2 * d[1]})
				if free(c) {
					out = append(out, Action{Unit: u.ID, Kind: Crane, To: c.index()})
				}
			}
		}
	case Recalibrate:
		var own []Unit
		for _, u := range g.units {
			if u.Side == side && movable(u) && !g.rooted(u.ID) {
				own = append(own, u)
			}
		}
		for i, u := range own {
			for _, v := range own[i+1:] {
				first, second := u.ID, v.ID
				if second < first {
					first, second = second, first
				}
				for _, a := range []string{"left", "right"} {
					for _, b := range []string{"left", "right"} {
						out = append(out, Action{Unit: first, Kind: Recalibrate, To: -1, Spin: a, Other: second, OtherSpin: b})
					}
				}
			}
		}
	case Roots, Howl:
		kind := raceAbility[g.powers.race[slot(side)]]
		for _, u := range g.units {
			if u.Side == side || !movable(u) || g.rooted(u.ID) {
				continue
			}
			if kind == Roots {
				out = append(out, Action{Unit: u.ID, Kind: Roots, To: -1})
				continue
			}
			out = append(out, Action{Unit: u.ID, Kind: Howl, To: -1, Spin: "left"}, Action{Unit: u.ID, Kind: Howl, To: -1, Spin: "right"})
		}
	}
	return out
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}

func spin(u *Unit, dir string) {
	if dir == "left" {
		u.Facing = (u.Facing + 3) % 4
	} else {
		u.Facing = (u.Facing + 1) % 4
	}
}

// canonical orders the two pieces of a recalibration, so either order is accepted.
func canonical(a Action) Action {
	if a.Kind == Recalibrate && a.Other < a.Unit {
		a.Unit, a.Other = a.Other, a.Unit
		a.Spin, a.OtherSpin = a.OtherSpin, a.Spin
	}
	return a
}

// AbilityState is what a side and its opponent see about the race ability.
type AbilityState struct {
	Side    Side   `json:"side"`
	Race    string `json:"race"`
	Ability string `json:"ability"`
	Charge  int    `json:"charge"`
	Need    int    `json:"need"`
	Ready   bool   `json:"ready"`
}

// Effects lists what abilities left on the board. Each lasts until its caster's next turn.
type Effects struct {
	Cairns []Placed `json:"cairns,omitempty"`
	Roots  []Bound  `json:"roots,omitempty"`
}
type Placed struct {
	Side Side `json:"side"`
	At   Cell `json:"at"`
}
type Bound struct {
	Side Side   `json:"side"`
	Unit string `json:"unit"`
}

func (g *Game) abilityState() ([]AbilityState, *Effects) {
	var states []AbilityState
	effects := Effects{}
	for _, side := range []Side{Humans, Orcs} {
		i := slot(side)
		if race := g.powers.race[i]; race != "" {
			states = append(states, AbilityState{side, race, raceAbility[race], g.powers.charge[i], AbilityCharge, g.ready(side)})
		}
		if g.powers.raised[i] {
			effects.Cairns = append(effects.Cairns, Placed{side, g.powers.cairn[i]})
		}
		if g.powers.rooted[i] != "" {
			effects.Roots = append(effects.Roots, Bound{side, g.powers.rooted[i]})
		}
	}
	if effects.Cairns == nil && effects.Roots == nil {
		return states, nil
	}
	return states, &effects
}
