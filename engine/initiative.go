package engine

// SetFirstSide applies the series order to a fresh board. The side to move
// is part of the repetition key, including for the very first position.
func (g *Game) SetFirstSide(side Side) error {
	if len(g.history) != 0 || (side != Humans && side != Orcs) {
		return ErrConflict
	}
	g.side = side
	g.positions = map[string]int{g.key(): 1}
	return nil
}
