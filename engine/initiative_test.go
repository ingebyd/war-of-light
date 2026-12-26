package engine

import "testing"

func TestFirstSide(t *testing.T) {
	g := New()
	if g.SetFirstSide("green") == nil || g.SetFirstSide(Orcs) != nil {
		t.Fatal("expected an orc opening")
	}
	if g.positions[g.key()] != 1 || len(g.positions) != 1 {
		t.Fatal("repetition must start from the selected side")
	}
	action := g.State().Legal[0]
	if g.Play(0, Humans, action) != ErrConflict || g.Play(0, Orcs, action) != nil {
		t.Fatal("only the selected side may open")
	}
	if g.State().Side != Humans || g.SetFirstSide(Orcs) == nil {
		t.Fatal("initiative must be locked after the first move")
	}
}
