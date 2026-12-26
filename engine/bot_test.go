package engine

import (
	"math/rand/v2"
	"slices"
	"testing"
	"time"
)

// quickFire must agree with the real rules on every legal move.
func TestQuickFireMatchesFire(t *testing.T) {
	random := rand.New(rand.NewPCG(1, 2))
	for game := 0; game < 30; game++ {
		g := NewRandom()
		for ply := 0; ply < 60 && g.winner == "" && !g.draw; ply++ {
			for _, a := range g.legal() {
				real := Game{side: g.side, units: slices.Clone(g.units)}
				real.fire(a)
				fast := slices.Clone(g.units)
				won := quickFire(fast, g.side, a)
				if won != real.winner || !slices.Equal(compact(fast), real.units) {
					t.Fatalf("diverged on %+v", a)
				}
			}
			moves := g.legal()
			play(t, g, moves[random.IntN(len(moves))])
		}
	}
}

// The bot takes a win in one, and when it can, avoids a move that lets the
// opponent win at once.
func TestBotTakesWinsAndAvoidsBlunders(t *testing.T) {
	random := rand.New(rand.NewPCG(3, 4))
	wins, safe := 0, 0
	// Random openings rarely offer a win in one, so play until both kinds of position came up.
	for game := 0; game < 60 && (game < 15 || wins == 0 || safe == 0); game++ {
		g := NewRandom()
		for ply := 0; ply < 60 && g.winner == "" && !g.draw; ply++ {
			state := g.State()
			preview, _ := g.Preview(state.Ply, state.Side)
			canWin, canSurvive := false, false
			for _, p := range preview {
				canWin = canWin || p.Winner == state.Side
				canSurvive = canSurvive || (p.Winner == "" && p.WinningReply == nil)
			}
			a, err := g.botMove(random, time.Now().Add(time.Second), 1)
			if err != nil {
				t.Fatal(err)
			}
			for _, p := range preview {
				if p.Action != a {
					continue
				}
				if canWin && p.Winner != state.Side {
					t.Fatalf("missed a win at ply %d", ply)
				}
				if !canWin && canSurvive && (p.WinningReply != nil || p.Winner == state.Side.Other()) {
					t.Fatalf("blundered at ply %d: %+v", ply, a)
				}
			}
			if canWin {
				wins++
			} else if canSurvive {
				safe++
			}
			play(t, g, a)
		}
	}
	if wins == 0 || safe == 0 {
		t.Fatal("no positions tested", wins, safe)
	}
}

func TestBotBeatsRandomPlay(t *testing.T) {
	random := rand.New(rand.NewPCG(5, 6))
	won := 0
	const games = 10
	for game := 0; game < games; game++ {
		g := NewRandom()
		bot := Side(Orcs)
		if game%2 == 0 {
			bot = Humans
		}
		for ply := 0; ply < 200 && g.winner == "" && !g.draw; ply++ {
			var a Action
			if g.side == bot {
				a, _ = g.botMove(random, time.Now().Add(time.Second), 2)
			} else {
				moves := g.legal()
				a = moves[random.IntN(len(moves))]
			}
			play(t, g, a)
		}
		if g.winner == bot {
			won++
		}
	}
	if won < games-1 {
		t.Fatalf("bot won only %d of %d", won, games)
	}
}

func TestBotMoveIsQuick(t *testing.T) {
	g := New()
	start := time.Now()
	if _, err := g.BotMove(0, Humans, nil); err != nil {
		t.Fatal(err)
	}
	if elapsed := time.Since(start); elapsed > botBudget+300*time.Millisecond {
		t.Fatal("too slow", elapsed)
	}
	if _, err := g.BotMove(1, Humans, nil); err == nil {
		t.Fatal("stale ply accepted")
	}
}

func TestBotDrawDecision(t *testing.T) {
	g := New()
	if accept, err := g.BotAcceptsDraw(0, Humans); err != nil || accept {
		t.Fatal("level start should be declined", accept, err)
	}
	// Strip the humans of every mirror and shield: now they are far behind.
	weak := g.Clone()
	weak.units = slices.DeleteFunc(weak.units, func(u Unit) bool {
		return u.Side == Humans && (u.Role == Mirror || u.Role == Shield)
	})
	if accept, _ := weak.BotAcceptsDraw(0, Humans); !accept {
		t.Fatal("a lost side should accept")
	}
	if _, err := g.BotAcceptsDraw(1, Humans); err == nil {
		t.Fatal("stale ply accepted")
	}
}
