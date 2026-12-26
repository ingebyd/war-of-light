package engine

// Preview describes one legal action and, if available, one immediate
// winning reply. It makes no claim about longer lines or strategic value.
type Preview struct {
	Turn
	Winner       Side  `json:"winner,omitempty"`
	Draw         bool  `json:"draw,omitempty"`
	WinningReply *Turn `json:"winningReply,omitempty"`
}

func (g *Game) Preview(ply int, side Side) ([]Preview, error) {
	if err := g.checkTurn(ply, side); err != nil {
		return nil, err
	}
	moves := g.legal()
	out := make([]Preview, 0, len(moves))
	// Only resolve reads the repetition counts. No simulated move records a visit.
	first := make([]Unit, len(g.units))
	second := make([]Unit, len(g.units))
	for _, a := range moves {
		copy(first, g.units)
		trial := Game{side: side, units: first, positions: g.positions, powers: g.powers}
		turn := trial.resolve(a)
		p := Preview{Turn: turn, Winner: trial.winner, Draw: trial.draw}
		// A ready enemy ability may win on the reply as well as a plain move.
		for _, b := range trial.legal() {
			n := copy(second, trial.units)
			reply := Game{side: trial.side, units: second[:n], powers: trial.powers}
			t := reply.fire(b)
			if reply.winner == trial.side {
				p.WinningReply = &t
				break
			}
		}
		out = append(out, p)
	}
	return out, nil
}
