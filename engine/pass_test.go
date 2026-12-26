package engine

import (
	"encoding/json"
	"testing"
)

func TestPass(t *testing.T) {
	g := New()
	before := len(g.positions)
	units := append([]Unit(nil), g.units...)
	side := g.side
	if err := g.Pass(1, side); err != ErrConflict {
		t.Fatal("stale ply must be refused", err)
	}
	if err := g.Pass(0, side.Other()); err != ErrConflict {
		t.Fatal("wrong side must be refused", err)
	}
	if err := g.Pass(0, side); err != nil {
		t.Fatal(err)
	}
	s := g.State()
	if s.Side != side.Other() || s.Ply != 1 || s.Last == nil || s.Last.Action.Kind != PassKind || s.Last.Shot.End != "none" {
		t.Fatalf("%+v", s)
	}
	if len(g.positions) != before || g.draw || g.winner != "" {
		t.Fatal("a pass must not count for repetition or end the game")
	}
	for i, u := range g.units {
		if u != units[i] {
			t.Fatal("a pass must not move a piece", u)
		}
	}
	// The other side plays on normally.
	play(t, g, g.legal()[0])
}

func TestPassKeepsCharge(t *testing.T) {
	g := New()
	if err := g.SetRaces(map[Side]string{Humans: "elf", Orcs: "undead"}); err != nil {
		t.Fatal(err)
	}
	me := slot(g.side)
	g.powers.charge[me] = 5
	g.powers.raised[me] = true
	g.powers.rooted[me] = "x"
	if err := g.Pass(0, g.side); err != nil {
		t.Fatal(err)
	}
	if g.powers.charge[me] != 5 || g.powers.raised[me] || g.powers.rooted[me] != "" {
		t.Fatalf("%+v", g.powers)
	}
}

// Pages read the points of every turn, so a pass sends an empty list, never null.
func TestPassJSON(t *testing.T) {
	g := New()
	if err := g.Pass(0, g.side); err != nil {
		t.Fatal(err)
	}
	for _, turn := range []Turn{*g.State().Last, g.History()[0]} {
		b, err := json.Marshal(turn.Shot)
		if err != nil || string(b) != `{"points":[],"end":"none"}` {
			t.Fatal(string(b), err)
		}
	}
}
