package engine

var cardinal = [4]Cell{{0, 1}, {1, 0}, {0, -1}, {-1, 0}}
var diagonal = [4]Cell{{1, 1}, {1, -1}, {-1, -1}, {-1, 1}}

func dot(v, w Cell) int       { return v[0]*w[0] + v[1]*w[1] }
func point(c Cell) [2]float64 { return [2]float64{float64(c[0]), float64(c[1])} }

func (g *Game) trace() Shot {
	board := g.board()
	var pos, dir Cell
	for _, u := range g.units {
		if u.Side == g.side && u.Role == Source {
			pos = u.At
			dir = cardinal[u.Facing]
			break
		}
	}
	path := [][2]float64{point(pos)}
	seen := map[[2]Cell]bool{}
	for {
		pos = pos.add(dir)
		if !pos.valid() {
			exit := [2]float64{float64(pos[0]) - .5*float64(dir[0]), float64(pos[1]) - .5*float64(dir[1])}
			return Shot{Path: append(path, exit), End: "exit"}
		}
		u := board[pos.index()]
		// A cairn absorbs any beam, the caster's own included.
		if u == nil && g.cairnAt(pos) {
			return Shot{Path: append(path, point(pos)), End: "block"}
		}
		if u == nil {
			continue
		}
		path = append(path, point(pos))
		key := [2]Cell{pos, dir}
		if seen[key] {
			return Shot{Path: path, End: "loop"}
		}
		seen[key] = true
		switch u.Role {
		case Source:
			return Shot{path, "block", u.ID}
		case Shield:
			if dot(dir, cardinal[u.Facing]) == -1 {
				return Shot{path, "block", u.ID}
			}
		case Prism, Mirror:
			normal := diagonal[u.Facing]
			d := dot(dir, normal)
			if u.Role == Prism || d < 0 {
				dir = Cell{dir[0] - d*normal[0], dir[1] - d*normal[1]}
				continue
			}
		}
		return Shot{path, "hit", u.ID}
	}
}
