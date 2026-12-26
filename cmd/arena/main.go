package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	mrand "math/rand/v2"
	"net/http"
	"sync"
	"time"

	"laserchess/engine"
)

type match struct {
	sync.Mutex
	game *engine.Game
}
type server struct {
	sync.Mutex
	matches map[string]*match
}
type command struct {
	Ply    *int        `json:"ply"`
	Side   engine.Side `json:"side"`
	Action struct {
		Unit      string `json:"unit"`
		Kind      string `json:"kind"`
		To        *int   `json:"to"`
		Spin      string `json:"spin"`
		Other     string `json:"other"`
		OtherSpin string `json:"otherSpin"`
	} `json:"action"`
}
type snapshot struct {
	ID string `json:"id"`
	engine.State
}

func send(w http.ResponseWriter, code int, value any) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Print(err)
	}
}
func (s *server) create(w http.ResponseWriter, r *http.Request) {
	var setup struct {
		Mode  string        `json:"mode"`
		First string        `json:"first"`
		Human []engine.Unit `json:"human"`
		Orc   []engine.Unit `json:"orc"`
		// Races of both seats turn on race abilities. Without them the classic rules apply.
		Races map[engine.Side]string `json:"races"`
	}
	if r.ContentLength != 0 && !decode(w, r, &setup) {
		return
	}
	var game *engine.Game
	if setup.Mode != "tactical" && (setup.Human != nil || setup.Orc != nil) {
		http.Error(w, "unexpected units", 400)
		return
	}
	switch setup.Mode {
	case "", "classic":
		game = engine.New()
	case "random":
		game = engine.NewRandom()
	case "varied":
		game = engine.NewVaried()
	case "tactical":
		var err error
		game, err = engine.NewTactical(setup.Human, setup.Orc)
		if err != nil {
			http.Error(w, err.Error(), 422)
			return
		}
	default:
		http.Error(w, "invalid opening mode", 400)
		return
	}
	// Rooms ask for one toss, then send the alternating side explicitly.
	// Unspecified keeps the original standalone API opening.
	if setup.First != "" {
		first := engine.Side(setup.First)
		if setup.First == "random" {
			var coin [1]byte
			rand.Read(coin[:])
			first = [2]engine.Side{engine.Humans, engine.Orcs}[coin[0]&1]
		}
		if game.SetFirstSide(first) != nil {
			http.Error(w, "invalid first side", http.StatusBadRequest)
			return
		}
	}
	if setup.Races != nil && game.SetRaces(setup.Races) != nil {
		http.Error(w, "invalid races", http.StatusBadRequest)
		return
	}
	var b [16]byte
	rand.Read(b[:])
	id := hex.EncodeToString(b[:])
	m := &match{game: game}
	initial := m.game.State()
	s.Lock()
	s.matches[id] = m
	s.Unlock()
	send(w, http.StatusCreated, snapshot{id, initial})
}

func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192))
	d.DisallowUnknownFields()
	if d.Decode(v) != nil || d.Decode(new(any)) != io.EOF {
		http.Error(w, "invalid request", 400)
		return false
	}
	return true
}

func formation(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Side  engine.Side   `json:"side"`
		Units []engine.Unit `json:"units"`
	}
	if !decode(w, r, &input) {
		return
	}
	if input.Side != engine.Humans && input.Side != engine.Orcs {
		http.Error(w, "invalid side", 400)
		return
	}
	if input.Units == nil {
		input.Units = engine.Draft(input.Side)
	}
	if err := engine.ValidateArmy(input.Side, input.Units); err != nil {
		http.Error(w, err.Error(), 422)
		return
	}
	send(w, 200, input.Units)
}
func (s *server) handle(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	s.Lock()
	m := s.matches[id]
	s.Unlock()
	if m == nil {
		http.NotFound(w, r)
		return
	}
	if r.Pattern == "POST /api/matches/{id}/bot" {
		var q struct {
			Ply  *int        `json:"ply"`
			Side engine.Side `json:"side"`
		}
		if !decode(w, r, &q) {
			return
		}
		if q.Ply == nil {
			http.Error(w, "missing ply", 400)
			return
		}
		m.Lock()
		game := m.game.Clone()
		m.Unlock()
		action, err := game.BotMove(*q.Ply, q.Side, mrand.New(mrand.NewChaCha8(seed())))
		if err != nil {
			http.Error(w, err.Error(), 409)
			return
		}
		send(w, 200, action)
		return
	}
	if r.Pattern == "POST /api/matches/{id}/draw" {
		var q struct {
			Ply  *int        `json:"ply"`
			Side engine.Side `json:"side"`
		}
		if !decode(w, r, &q) {
			return
		}
		if q.Ply == nil {
			http.Error(w, "missing ply", 400)
			return
		}
		m.Lock()
		game := m.game.Clone()
		m.Unlock()
		accept, err := game.BotAcceptsDraw(*q.Ply, q.Side)
		if err != nil {
			http.Error(w, err.Error(), 409)
			return
		}
		send(w, 200, map[string]bool{"accept": accept})
		return
	}
	// The room gives away the turn of a side that ran out of time for its move.
	if r.Pattern == "POST /api/matches/{id}/pass" {
		var q struct {
			Ply  *int        `json:"ply"`
			Side engine.Side `json:"side"`
		}
		if !decode(w, r, &q) {
			return
		}
		if q.Ply == nil {
			http.Error(w, "missing ply", 400)
			return
		}
		m.Lock()
		err := m.game.Pass(*q.Ply, q.Side)
		response := snapshot{id, m.game.State()}
		m.Unlock()
		status := 200
		if err != nil {
			status = 409
		}
		send(w, status, response)
		return
	}
	if r.Pattern == "POST /api/matches/{id}/preview" {
		var q struct {
			Ply  *int        `json:"ply"`
			Side engine.Side `json:"side"`
		}
		if !decode(w, r, &q) {
			return
		}
		if q.Ply == nil {
			http.Error(w, "missing ply", 400)
			return
		}
		m.Lock()
		preview, err := m.game.Preview(*q.Ply, q.Side)
		m.Unlock()
		if err != nil {
			http.Error(w, err.Error(), 409)
			return
		}
		send(w, 200, preview)
		return
	}
	if r.Method == http.MethodPost {
		var c command
		d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		d.DisallowUnknownFields()
		bad := d.Decode(&c) != nil || d.Decode(new(any)) != io.EOF || c.Ply == nil
		// Rotations and most abilities have no destination. Only steps, swaps, the crane and the cairn need one.
		if !bad && c.Action.To == nil && c.Action.Kind != "step" && c.Action.Kind != "swap" && c.Action.Kind != engine.Crane && c.Action.Kind != engine.Cairn {
			c.Action.To = new(int)
			*c.Action.To = -1
		}
		if bad || c.Action.To == nil {
			http.Error(w, "invalid command", 400)
			return
		}
		m.Lock()
		err := m.game.Play(*c.Ply, c.Side, engine.Action{
			Unit: c.Action.Unit, Kind: c.Action.Kind, To: *c.Action.To,
			Spin: c.Action.Spin, Other: c.Action.Other, OtherSpin: c.Action.OtherSpin,
		})
		response := snapshot{id, m.game.State()}
		m.Unlock()
		status := 200
		if errors.Is(err, engine.ErrIllegal) {
			status = 422
		} else if err != nil {
			status = 409
		}
		send(w, status, response)
		return
	}
	m.Lock()
	var payload any
	if r.Pattern == "GET /api/matches/{id}/turns" {
		payload = m.game.History()
	} else {
		payload = snapshot{id, m.game.State()}
	}
	m.Unlock()
	send(w, 200, payload)
}

func routes() http.Handler {
	s := &server{matches: make(map[string]*match)}
	mux := http.NewServeMux()
	mux.HandleFunc("POST /api/formations", formation)
	mux.HandleFunc("POST /api/matches", s.create)
	mux.HandleFunc("GET /api/matches/{id}", s.handle)
	mux.HandleFunc("GET /api/matches/{id}/turns", s.handle)
	mux.HandleFunc("POST /api/matches/{id}/turns", s.handle)
	mux.HandleFunc("POST /api/matches/{id}/preview", s.handle)
	mux.HandleFunc("POST /api/matches/{id}/bot", s.handle)
	mux.HandleFunc("POST /api/matches/{id}/draw", s.handle)
	mux.HandleFunc("POST /api/matches/{id}/pass", s.handle)
	return mux
}
func main() {
	srv := http.Server{Addr: ":8080", Handler: routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second}
	log.Print("White Pass local match API on :8080")
	log.Fatal(srv.ListenAndServe())
}

// seed gives each bot move its own randomness, so equal moves vary between games.
func seed() (s [32]byte) {
	rand.Read(s[:])
	return s
}
