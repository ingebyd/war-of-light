package engine

import (
	"slices"
	"testing"
)

// skirmish is a tiny board: the human source fires north along column A, the orc source fires
// south along column J and leaves the board.
func skirmish(extra ...Unit) *Game {
	units := []Unit{
		{ID: "hs", Side: Humans, Role: Source, At: Cell{0, 0}, Facing: 0},
		{ID: "hc", Side: Humans, Role: Core, At: Cell{5, 0}},
		{ID: "os", Side: Orcs, Role: Source, At: Cell{9, 9}, Facing: 2},
		{ID: "oc", Side: Orcs, Role: Core, At: Cell{8, 9}},
	}
	g := &Game{units: append(units, extra...), side: Humans}
	g.positions = map[string]int{g.key(): 1}
	return g
}

func charged(t *testing.T, g *Game, human, orc string) {
	t.Helper()
	if err := g.SetRaces(map[Side]string{Humans: human, Orcs: orc}); err != nil {
		t.Fatal(err)
	}
	g.powers.charge = [2]int{AbilityCharge, AbilityCharge}
}

func abilities(g *Game) []Action {
	return slices.DeleteFunc(g.legal(), func(a Action) bool { return !isAbility(a.Kind) })
}

func unit(g *Game, id string) *Unit {
	for i := range g.units {
		if g.units[i].ID == id {
			return &g.units[i]
		}
	}
	return nil
}

func TestClassicMatchHasNoAbilities(t *testing.T) {
	g := New()
	if len(abilities(g)) != 0 || g.State().Abilities != nil {
		t.Fatal("a match without races must play the classic rules")
	}
	if g.SetRaces(map[Side]string{Humans: "dwarf"}) != ErrRace {
		t.Fatal("unknown race accepted")
	}
}

func TestChargeFillsOverTwentyOwnTurnsAndEmptiesOnUse(t *testing.T) {
	g := skirmish(Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1},
		Unit{ID: "om", Side: Orcs, Role: Mirror, At: Cell{6, 6}, Facing: 1})
	if err := g.SetRaces(map[Side]string{Humans: "beast", Orcs: "orc"}); err != nil {
		t.Fatal(err)
	}
	// Each side gains one point per own turn.
	for turn, id := range []string{"hm", "om", "hm"} {
		if err := g.Play(turn, g.side, Action{Unit: id, Kind: "left", To: -1}); err != nil {
			t.Fatal(turn, err)
		}
	}
	if got := g.powers.charge; got != [2]int{2, 1} {
		t.Fatalf("charge %v", got)
	}
	// The last point arrives with the twentieth own turn, and the ability is ready on the next one.
	g.powers.charge[1] = AbilityCharge - 1
	if err := g.Play(3, Orcs, Action{Unit: "om", Kind: "left", To: -1}); err != nil {
		t.Fatal(err)
	}
	g.powers.charge[0] = AbilityCharge - 1
	if len(abilities(g)) != 0 {
		t.Fatal("ability ready before the twentieth own turn")
	}
	if err := g.Play(4, Humans, Action{Unit: "hm", Kind: "right", To: -1}); err != nil {
		t.Fatal(err)
	}
	if err := g.Play(5, Orcs, Action{Kind: Crane, Unit: "om", To: Cell{8, 8}.index()}); err != nil {
		t.Fatal("orc crane should be ready:", err)
	}
	s := g.State()
	if s.Abilities[0].Charge != AbilityCharge || !s.Abilities[0].Ready || s.Abilities[0].Ability != Howl {
		t.Fatalf("%+v", s.Abilities)
	}
	howl := Action{Unit: "om", Kind: Howl, To: -1, Spin: "left"}
	if err := g.Play(6, Humans, howl); err != nil {
		t.Fatal(err)
	}
	if got := g.State().Abilities[0]; got.Charge != 0 || got.Ready {
		t.Fatalf("charge after use: %+v", got)
	}
	// Turned left twice by the orcs, carried, then howled left once more.
	if unit(g, "om").Facing != 2 {
		t.Fatal("howl did not rotate the enemy mirror")
	}
}

func TestCairnAbsorbsEveryBeamUntilTheCastersNextTurn(t *testing.T) {
	// Without the cairn the human beam would destroy the orc shield on A6.
	g := skirmish(Unit{ID: "osh", Side: Orcs, Role: Shield, At: Cell{0, 5}, Facing: 1},
		Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1})
	charged(t, g, "undead", "orc")
	far := Action{Kind: Cairn, To: Cell{0, 7}.index()}
	if slices.Contains(abilities(g), far) {
		t.Fatal("cairn allowed more than two cells from every own piece")
	}
	if err := g.Play(0, Humans, Action{Kind: Cairn, To: Cell{0, 2}.index()}); err != nil {
		t.Fatal(err)
	}
	last := g.State().Last
	if last.Shot.End != "block" || unit(g, "osh") == nil {
		t.Fatalf("cairn did not absorb the caster's own beam: %+v", last.Shot)
	}
	if e := g.State().Effects; e == nil || len(e.Cairns) != 1 || e.Cairns[0].At != (Cell{0, 2}) {
		t.Fatalf("effects: %+v", e)
	}
	for _, a := range g.legal() {
		if a.To == (Cell{0, 2}).index() {
			t.Fatalf("a piece may enter the cairn: %+v", a)
		}
	}
	if err := g.Play(1, Orcs, Action{Unit: "osh", Kind: "left", To: -1}); err != nil {
		t.Fatal(err)
	}
	if err := g.Play(2, Humans, Action{Unit: "hm", Kind: "left", To: -1}); err != nil {
		t.Fatal(err)
	}
	if g.State().Effects != nil {
		t.Fatal("the cairn outlived the caster's next turn")
	}
	if unit(g, "osh") != nil {
		t.Fatal("once the cairn fell, the beam should reach the shield")
	}
}

func TestCraneCarriesOwnPieceExactlyTwoCells(t *testing.T) {
	g := skirmish(Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1},
		Unit{ID: "hp", Side: Humans, Role: Prism, At: Cell{4, 3}, Facing: 0},
		Unit{ID: "osh", Side: Orcs, Role: Shield, At: Cell{6, 6}, Facing: 2})
	charged(t, g, "orc", "human")
	got := abilities(g)
	if !slices.Contains(got, Action{Unit: "hm", Kind: Crane, To: Cell{5, 3}.index()}) {
		t.Fatal("the crane must lift over the prism on E4")
	}
	for _, a := range got {
		if a.Unit == "hs" || a.Unit == "hc" || a.Unit == "osh" {
			t.Fatalf("crane may carry only own mirrors, prisms and shields: %+v", a)
		}
		from := unit(g, a.Unit).At
		to := Cell{a.To % Size, a.To / Size}
		if d := max(abs(to[0]-from[0]), abs(to[1]-from[1])); d != 2 {
			t.Fatalf("crane moved %d cells: %+v", d, a)
		}
	}
	if err := g.Play(0, Humans, Action{Unit: "hm", Kind: Crane, To: Cell{5, 3}.index()}); err != nil {
		t.Fatal(err)
	}
	if m := unit(g, "hm"); m.At != (Cell{5, 3}) || m.Facing != 1 {
		t.Fatalf("crane must keep the facing: %+v", m)
	}
}

func TestRecalibrationRotatesTwoOwnPiecesInEitherOrder(t *testing.T) {
	g := skirmish(Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1},
		Unit{ID: "hsh", Side: Humans, Role: Shield, At: Cell{6, 2}, Facing: 0})
	charged(t, g, "human", "orc")
	if err := g.Play(0, Humans, Action{Unit: "hsh", Kind: Recalibrate, To: -1, Spin: "right", Other: "hm", OtherSpin: "left"}); err != nil {
		t.Fatal(err)
	}
	if unit(g, "hsh").Facing != 1 || unit(g, "hm").Facing != 0 {
		t.Fatal("recalibration did not turn both pieces")
	}
	if last := g.State().Last.Action; last.Unit != "hm" || last.Spin != "left" || last.Other != "hsh" {
		t.Fatalf("recorded action is not canonical: %+v", last)
	}
}

func TestRootsHoldAnEnemyPieceForOneTurn(t *testing.T) {
	g := skirmish(Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1},
		Unit{ID: "om", Side: Orcs, Role: Mirror, At: Cell{6, 6}, Facing: 1},
		Unit{ID: "op", Side: Orcs, Role: Prism, At: Cell{7, 6}, Facing: 0})
	charged(t, g, "elf", "orc")
	for _, a := range abilities(g) {
		if a.Unit == "os" || a.Unit == "oc" {
			t.Fatalf("roots may not bind a source or a citadel: %+v", a)
		}
	}
	if err := g.Play(0, Humans, Action{Unit: "om", Kind: Roots, To: -1}); err != nil {
		t.Fatal(err)
	}
	for _, a := range g.legal() {
		if a.Unit == "om" || (a.Kind == "swap" && a.To == (Cell{6, 6}).index()) || (a.Kind == Crane && a.Unit == "om") {
			t.Fatalf("a rooted piece acted: %+v", a)
		}
	}
	if err := g.Play(1, Orcs, Action{Unit: "op", Kind: "left", To: -1}); err != nil {
		t.Fatal(err)
	}
	if err := g.Play(2, Humans, Action{Unit: "hm", Kind: "left", To: -1}); err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(g.legal(), Action{Unit: "om", Kind: "left", To: -1}) {
		t.Fatal("roots did not let go after the caster's next turn")
	}
}

func TestAbilityMayWinOnTheSpot(t *testing.T) {
	// Turned left, the orc mirror on A5 sends the human beam east into the orc citadel on F5.
	g := skirmish(Unit{ID: "om", Side: Orcs, Role: Mirror, At: Cell{0, 4}, Facing: 2},
		Unit{ID: "oc2", Side: Orcs, Role: Shield, At: Cell{7, 7}, Facing: 0})
	unit(g, "oc").At = Cell{5, 4}
	charged(t, g, "beast", "orc")
	win := Action{Unit: "om", Kind: Howl, To: -1, Spin: "left"}
	if !slices.Contains(abilities(g), win) {
		t.Fatal("a howl that hits the citadel on the same shot is a legal win")
	}
	bot, err := g.Clone().BotMove(0, Humans, nil)
	if err != nil || bot != win {
		t.Fatalf("the bot must take the winning howl, got %+v %v", bot, err)
	}
	if err := g.Play(0, Humans, win); err != nil {
		t.Fatal(err)
	}
	if g.winner != Humans {
		t.Fatal("the howl's shot did not win")
	}
}

func TestRepetitionSeesReadinessNotTheExactCharge(t *testing.T) {
	g := skirmish()
	charged(t, g, "human", "orc")
	g.powers.charge = [2]int{3, 5}
	a := g.key()
	g.powers.charge = [2]int{7, 1}
	if g.key() != a {
		t.Fatal("an exact charge must not split repetition")
	}
	g.powers.charge[0] = AbilityCharge
	if g.key() == a {
		t.Fatal("a ready ability must change the position")
	}
}

func TestPreviewAndBotKeepCairns(t *testing.T) {
	g := skirmish(Unit{ID: "osh", Side: Orcs, Role: Shield, At: Cell{0, 5}, Facing: 1},
		Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1})
	charged(t, g, "undead", "orc")
	previews, err := g.Preview(0, Humans)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, p := range previews {
		if p.Action == (Action{Kind: Cairn, To: Cell{0, 2}.index()}) {
			found = p.Shot.End == "block"
		}
	}
	if !found {
		t.Fatal("preview must show the cairn absorbing the shot")
	}
	move, err := g.BotMove(0, Humans, nil)
	if err != nil || isAbility(move.Kind) {
		t.Fatalf("bot cast an ability or failed: %+v %v", move, err)
	}
}

func TestBotCastsWhenItPays(t *testing.T) {
	// The orc shield on A6 faces the human beam. Turned by a howl, it falls to the same shot.
	g := skirmish(Unit{ID: "osh", Side: Orcs, Role: Shield, At: Cell{0, 5}, Facing: 2})
	charged(t, g, "beast", "orc")
	move, err := g.BotMove(0, Humans, nil)
	if err != nil || move.Kind != Howl || move.Unit != "osh" {
		t.Fatalf("bot should howl the shield away: %+v %v", move, err)
	}
}

func TestBotKeepsItsChargeWhenACastGainsNothing(t *testing.T) {
	// A far orc mirror the human beam never reaches: turning it gains nothing.
	g := skirmish(Unit{ID: "om", Side: Orcs, Role: Mirror, At: Cell{6, 6}, Facing: 1},
		Unit{ID: "hm", Side: Humans, Role: Mirror, At: Cell{3, 3}, Facing: 1})
	charged(t, g, "beast", "orc")
	move, err := g.BotMove(0, Humans, nil)
	if err != nil || isAbility(move.Kind) {
		t.Fatalf("bot wasted its charge: %+v %v", move, err)
	}
}

func TestPreviewWarnsOfAWinningEnemyAbility(t *testing.T) {
	// Orcs move. A human howl could then turn their mirror on A5 into their own citadel's line.
	g := skirmish(Unit{ID: "om", Side: Orcs, Role: Mirror, At: Cell{0, 4}, Facing: 2},
		Unit{ID: "oc2", Side: Orcs, Role: Shield, At: Cell{7, 7}, Facing: 0})
	unit(g, "oc").At = Cell{5, 4}
	charged(t, g, "beast", "orc")
	g.side = Orcs
	previews, err := g.Preview(0, Orcs)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range previews {
		if p.Turn.Action == (Action{Unit: "oc2", Kind: "left", To: -1}) {
			if p.WinningReply == nil || p.WinningReply.Action.Kind != Howl {
				t.Fatalf("turning a far shield leaves the howl open, got %+v", p.WinningReply)
			}
			return
		}
	}
	t.Fatal("no preview for the shield turn")
}
