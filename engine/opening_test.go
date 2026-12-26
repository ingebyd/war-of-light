package engine

import "testing"

func TestRandomFormation(t *testing.T) {
	seen := map[string]bool{}
	for i := 0; i < 1000; i++ {
		g := NewRandom()
		seen[g.key()] = true
		board := g.board()
		for _, side := range []Side{Humans, Orcs} {
			var army []Unit
			var core Cell
			for _, u := range g.units {
				if side != u.Side {
					continue
				}
				army = append(army, u)
				if u.Role == Core {
					core = u.At
				}
				twin := board[99-u.At.index()]
				if twin == nil || twin.Side == u.Side || twin.Role != u.Role || twin.Facing != (u.Facing+2)%4 {
					t.Fatal("symmetry", u)
				}
			}
			if err := ValidateArmy(side, army); err != nil {
				t.Fatal(army)
			}
			forward := 0
			if side == Orcs {
				forward = 2
			}
			guard := board[core.add(cardinal[forward]).index()]
			if guard == nil || guard.Role != Shield || guard.Facing != forward {
				t.Fatal("front", core, guard)
			}
			open, defended := 0, 0
			for _, d := range []int{1, 3} {
				p := core.add(cardinal[d])
				if u := board[p.index()]; u != nil {
					if u.Role != Shield || u.Facing != d {
						t.Fatal("lateral shield", core, u)
					}
					defended++
					continue
				}
				for ; p.valid(); p = p.add(cardinal[d]) {
					if board[p.index()] != nil {
						t.Fatal("obstructed flank", core, p)
					}
				}
				open++
			}
			if open != 1 || defended != 1 {
				t.Fatal(core)
			}
			g.side = side
			shot := g.trace()
			if shot.End != "block" || shot.Target != string(side.Other())+"2" {
				t.Fatal("opening beam", shot)
			}
			for _, a := range g.legal() {
				sim := Game{units: append([]Unit(nil), g.units...), side: side}
				sim.fire(a)
				if sim.winner != "" {
					t.Fatal("immediate win", a, side)
				}
			}
		}
	}
	if len(seen) < 990 {
		t.Fatalf("only %d distinct layouts", len(seen))
	}
}
func TestTacticalFormation(t *testing.T) {
	a, b := Draft(Humans), Draft(Orcs)
	game, err := NewTactical(a, b)
	if err != nil || game.positions[game.key()] != 1 || game.side != Humans || len(game.units) != 26 {
		t.Fatal(err)
	}
	for _, bad := range []func([]Unit){
		func(u []Unit) { u[2].At = u[4].At },
		func(u []Unit) { u[1].At = Cell{4, 2} },
		func(u []Unit) { u[3].At = Cell{1, 5} },
		func(u []Unit) { u[3].At = Cell{-1, 0} },
		func(u []Unit) { u[3].Facing = 4 },
		func(u []Unit) { u[3].Role = Prism },
		func(u []Unit) { u[3].ID = u[2].ID },
		func(u []Unit) { u[3].Side = Orcs },
		func(u []Unit) { u[0].Facing = 3 },
		func(u []Unit) { u[0].At = Cell{6, 0} },
	} {
		units := append([]Unit(nil), a...)
		bad(units)
		if _, err = NewTactical(units, b); err == nil {
			t.Fatal("invalid formation accepted", units)
		}
	}
	if _, err = NewTactical(a[:12], b); err == nil {
		t.Fatal("missing unit")
	}
}

func TestVariedOpening(t *testing.T) {
	classicKey, seen := New().key(), map[string]bool{}
	for i := 0; i < 200; i++ {
		g := NewVaried()
		if g.key() == classicKey || !g.safeOpening() {
			t.Fatal("not a fair variation")
		}
		for _, u := range g.units {
			if u.Side == Humans && u.At[1] >= Size/2 {
				t.Fatal("left its half", u)
			}
			// Both directions the cannon can turn to must point into the board.
			if u.Role == Source {
				for _, f := range []int{u.Facing, u.Facing + 1 - 2*(u.Facing%2)} {
					d := cardinal[(f+4)%4]
					if !u.At.add(d).valid() {
						t.Fatal("cannon fires off the board", u, f)
					}
				}
			}
		}
		seen[g.key()] = true
	}
	if len(seen) < 50 {
		t.Fatal("too few variations", len(seen))
	}
}
