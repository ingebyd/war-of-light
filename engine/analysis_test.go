package engine

import (
	"slices"
	"testing"
	"time"
)

func TestFromPositionMatchesLiveGame(t *testing.T) {
	g := New()
	for ply := range 4 {
		a, err := g.BotMove(ply, g.side, nil)
		if err != nil {
			t.Fatal(err)
		}
		if err := g.Play(ply, g.side, a); err != nil {
			t.Fatal(err)
		}
	}
	s := g.State()
	copy := FromPosition(s.Side, s.Ply, s.Units, s.Abilities, s.Effects)
	if copy.key() != g.key() || !slices.Equal(copy.legal(), g.legal()) {
		t.Fatal("rebuilt position differs from the live one")
	}
	if _, err := copy.BotMove(s.Ply, s.Side, nil); err != nil {
		t.Fatalf("rebuilt game should accept the current ply: %v", err)
	}
}

func TestRankPutsTheWinFirst(t *testing.T) {
	units := []Unit{
		{ID: "human0", Side: Humans, Role: Source, At: Cell{0, 0}, Facing: 0},
		{ID: "human1", Side: Humans, Role: Core, At: Cell{5, 0}},
		{ID: "human2", Side: Humans, Role: Mirror, At: Cell{5, 5}, Facing: 0},
		{ID: "orc0", Side: Orcs, Role: Source, At: Cell{9, 9}, Facing: 3},
		{ID: "orc1", Side: Orcs, Role: Core, At: Cell{0, 5}},
	}
	g := FromPosition(Humans, 7, units, nil, nil)
	ranked := g.Rank(time.Second, 2)
	if len(ranked) != len(g.legal()) {
		t.Fatalf("ranked %d moves, want %d", len(ranked), len(g.legal()))
	}
	if ranked[0].Score != WinScore {
		t.Fatalf("best score %d, want a win", ranked[0].Score)
	}
}

func TestLanesFindTheSquareOneReflectorAway(t *testing.T) {
	// The human beam runs north along column A. The orc citadel sits on row 6, so a
	// reflector on A6 would bend the beam east into it.
	units := []Unit{
		{ID: "human0", Side: Humans, Role: Source, At: Cell{0, 0}, Facing: 0},
		{ID: "human1", Side: Humans, Role: Core, At: Cell{5, 0}},
		{ID: "human2", Side: Humans, Role: Mirror, At: Cell{1, 4}, Facing: 0},
		{ID: "orc0", Side: Orcs, Role: Source, At: Cell{9, 9}, Facing: 3},
		{ID: "orc1", Side: Orcs, Role: Core, At: Cell{6, 5}},
	}
	g := FromPosition(Humans, 3, units, nil, nil)
	got := g.Lanes(Humans)
	want := Lane{At: Cell{0, 5}, Beam: Cell{0, 1}, Out: Cell{1, 0}, Near: []string{"human2"}}
	if len(got) != 1 || got[0].At != want.At || got[0].Beam != want.Beam || got[0].Out != want.Out || !slices.Equal(got[0].Near, want.Near) {
		t.Fatalf("human lanes = %+v, want [%+v]", got, want)
	}
	// The orc beam runs west along row 10 and crosses column F above the human citadel.
	orc := g.Lanes(Orcs)
	if len(orc) != 1 || orc[0].At != (Cell{5, 9}) || orc[0].Out != (Cell{0, -1}) {
		t.Fatalf("orc lanes = %+v, want one through F10 heading south", orc)
	}
}
