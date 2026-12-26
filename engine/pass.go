package engine

// PassKind marks a turn the room gave away because its side ran out of time for the move.
const PassKind = "pass"

// Pass hands the turn to the other side without a move or a shot. It charges no ability,
// ends the effects of the passing side as its turn would, and records no position for repetition.
func (g *Game) Pass(ply int, side Side) error {
	if err := g.checkTurn(ply, side); err != nil {
		return err
	}
	me := slot(g.side)
	g.powers.raised[me], g.powers.rooted[me] = false, ""
	g.history = append(g.history, Turn{
		Side:   g.side,
		Action: Action{Kind: PassKind, To: -1},
		From:   Cell{-1, -1},
		Shot:   Shot{Path: [][2]float64{}, End: "none"},
	})
	g.side = g.side.Other()
	return nil
}
