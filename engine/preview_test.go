package engine

import (
	"maps"
	"reflect"
	"slices"
	"testing"
)

func TestPreviewMatchesPlay(t *testing.T) {
	for _, game := range []*Game{New(), NewRandom()} {
		for i := 0; i < 4; i++ {
			before, history, keys := game.State(), game.History(), maps.Clone(game.positions)
			variants, err := game.Preview(before.Ply, before.Side)
			if err != nil || len(variants) != len(before.Legal) {
				t.Fatal("missing moves", err)
			}
			if !reflect.DeepEqual(before, game.State()) || !reflect.DeepEqual(history, game.History()) || !maps.Equal(keys, game.positions) {
				t.Fatal("preview changed match")
			}
			for j, p := range variants {
				trial := *game
				trial.positions = maps.Clone(keys)
				trial.units = slices.Clone(game.units)
				trial.history = slices.Clone(game.history)
				play(t, &trial, before.Legal[j])
				if !reflect.DeepEqual(trial.history[i], p.Turn) || p.Winner != trial.winner || p.Draw != trial.draw {
					t.Fatalf("diverged: %+v", p)
				}
				if b := p.WinningReply; b != nil {
					play(t, &trial, b.Action)
					if trial.winner != before.Side.Other() || !reflect.DeepEqual(trial.history[i+1], *b) {
						t.Fatal("incorrect reply", p)
					}
				}
			}
			play(t, game, variants[0].Action)
			if game.winner != "" || game.draw {
				break
			}
		}
	}
}
func TestPreviewDetectsThreatAndDraw(t *testing.T) {
	g := New()
	if _, err := g.Preview(1, Humans); err != ErrConflict {
		t.Fatal(err)
	}
	if _, err := g.Preview(0, Orcs); err != ErrConflict {
		t.Fatal(err)
	}
	variants, _ := g.Preview(0, Humans)
	var exposed bool
	for _, p := range variants {
		if p.Action == (Action{Unit: "human2", Kind: "step", To: 15}) {
			exposed = p.WinningReply != nil && p.WinningReply.Shot.Target == "human1"
		}
	}
	if !exposed {
		t.Fatal("missed unguarded citadel")
	}
	for i := 0; i < 2; i++ {
		for _, kind := range []string{"right", "left"} {
			for _, id := range []string{"human0", "orc0"} {
				a := Action{Unit: id, Kind: kind, To: -1}
				if len(g.history) == 7 {
					variants, _ = g.Preview(7, Orcs)
					if !slices.ContainsFunc(variants, func(p Preview) bool { return p.Action == a && p.Draw && p.WinningReply == nil }) {
						t.Fatal("missed draw")
					}
				}
				play(t, g, a)
			}
		}
	}
	if _, err := g.Preview(8, Humans); err != ErrFinished {
		t.Fatal(err)
	}
}
