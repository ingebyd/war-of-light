package engine

import (
	"math/rand"
	"reflect"
	"testing"
)

func play(t *testing.T, g *Game, a Action) Turn {
	t.Helper()
	if err := g.Play(len(g.history), g.side, a); err != nil {
		t.Fatalf("%+v: %v", a, err)
	}
	return g.history[len(g.history)-1]
}
func TestOpening(t *testing.T) {
	g := New()
	if len(g.units) != 26 {
		t.Fatal(g.units)
	}
	b := g.board()
	for _, u := range g.units {
		twin := b[99-u.At.index()]
		if twin == nil || twin.Side == u.Side || twin.Role != u.Role || (twin.Facing+2)%4 != u.Facing {
			t.Fatal(u)
		}
	}
	shot := g.trace()
	if shot.End != "block" || !reflect.DeepEqual(shot.Path, [][2]float64{{0, 0}, {0, 3}, {5, 3}, {5, 8}}) {
		t.Fatal(shot)
	}
	for _, a := range g.legal() {
		m := New()
		play(t, m, a)
		if m.winner != "" {
			t.Fatalf("opening %v ends immediately", a)
		}
	}
}
func TestVictory(t *testing.T) {
	g := New()
	play(t, g, Action{Unit: "human2", Kind: "step", To: 15})
	last := play(t, g, Action{Unit: "orc6", Kind: "right", To: -1})
	if g.winner != Orcs || last.Shot.Target != "human1" || len(g.units) != 25 || len(g.legal()) > 0 {
		t.Fatal(last, g.State())
	}
	if g.Play(2, Humans, Action{}) != ErrFinished {
		t.Fatal("accepted turn after win")
	}
}
func TestFriendlyFire(t *testing.T) {
	g := New()
	g.units = []Unit{{"A", Humans, Source, Cell{0, 0}, 0}, {"C", Humans, Core, Cell{0, 2}, 0}}
	play(t, g, Action{Unit: "C", Kind: "step", To: 10})
	if g.winner != Orcs {
		t.Fatal("own core must lose")
	}
}
func TestRotationAndBlocks(t *testing.T) {
	g := New()
	s := play(t, g, Action{Unit: "human5", Kind: "left", To: -1}).Shot
	if s.End != "exit" || s.Path[len(s.Path)-1] != [2]float64{5, -.5} {
		t.Fatal(s)
	}
	g = New()
	s = play(t, g, Action{Unit: "human0", Kind: "right", To: -1}).Shot
	if s.End != "block" || s.Target != "human3" {
		t.Fatal(s)
	}
}
func TestAbsorption(t *testing.T) {
	for _, tt := range []struct {
		role Role
		f    int
		end  string
	}{
		{Shield, 2, "block"}, {Shield, 0, "hit"}, {Shield, 3, "hit"}, {Source, 2, "block"},
		{Mirror, 0, "hit"}, {Mirror, 1, "exit"}, {Mirror, 2, "exit"}, {Mirror, 3, "hit"},
		{Prism, 0, "exit"}, {Prism, 1, "exit"}, {Prism, 2, "exit"}, {Prism, 3, "exit"},
	} {
		g := New()
		g.units = []Unit{{"A", Humans, Source, Cell{0, 0}, 0}, {"B", Orcs, tt.role, Cell{0, 3}, tt.f}}
		if got := g.trace(); got.End != tt.end {
			t.Fatal(tt, got)
		}
	}
}
func TestSwap(t *testing.T) {
	g := New()
	b := g.board()
	a, v := *b[21], *b[30]
	play(t, g, Action{Unit: a.ID, Kind: "swap", To: 30})
	b = g.board()
	if b[30].ID != a.ID || b[21].ID != v.ID || b[30].Facing != a.Facing || b[21].Facing != v.Facing {
		t.Fatal("swap")
	}
}
func TestRejectWithoutMutation(t *testing.T) {
	g := New()
	orig := g.State()
	for _, a := range []Action{{Unit: "human0", Kind: "step", To: 1}, {Unit: "human0", Kind: "left", To: -1}, {Unit: "human1", Kind: "right", To: -1}, {Unit: "orc5", Kind: "right", To: -1}, {Unit: "human2", Kind: "step", To: -1}, {Unit: "human4", Kind: "step", To: 100}, {Unit: "human4", Kind: "step", To: 99}, {Unit: "human2", Kind: "step", To: 4}} {
		if g.Play(0, Humans, a) != ErrIllegal || !reflect.DeepEqual(orig, g.State()) {
			t.Fatal(a)
		}
	}
	if g.Play(1, Humans, orig.Legal[0]) != ErrConflict || g.Play(0, Orcs, orig.Legal[0]) != ErrConflict {
		t.Fatal("stale")
	}
}
func TestRepetition(t *testing.T) {
	g := New()
	for i := 0; i < 2; i++ {
		for _, k := range []string{"right", "left"} {
			for _, u := range []string{"human0", "orc0"} {
				play(t, g, Action{Unit: u, Kind: k, To: -1})
			}
		}
	}
	if !g.draw || len(g.legal()) != 0 {
		t.Fatal(g.State())
	}
}
func TestDeterministicReplay(t *testing.T) {
	rng := rand.New(rand.NewSource(13))
	for n := 0; n < 16; n++ {
		a, b := New(), New()
		for i := 0; i < 120; i++ {
			moves := a.legal()
			if len(moves) == 0 {
				break
			}
			play(t, a, moves[rng.Intn(len(moves))])
			seen := map[Cell]bool{}
			for _, u := range a.units {
				if !u.At.valid() || seen[u.At] {
					t.Fatal(u)
				}
				seen[u.At] = true
			}
		}
		for _, turn := range a.History() {
			play(t, b, turn.Action)
		}
		if !reflect.DeepEqual(a, b) {
			t.Fatal("replay diverged")
		}
	}
}
