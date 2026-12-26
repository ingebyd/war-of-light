package main

import (
	"bytes"
	"encoding/json"
	"laserchess/engine"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
)

func TestLocalMatch(t *testing.T) {
	mux := routes()
	req := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		return w
	}
	var s snapshot
	initial := req(http.MethodPost, "/api/matches", "")
	if initial.Code != 201 || json.Unmarshal(initial.Body.Bytes(), &s) != nil || s.ID == "" {
		t.Fatal(initial)
	}
	path := "/api/matches/" + s.ID
	if req("GET", path+"0", "").Code != 404 {
		t.Fatal("unknown id")
	}
	for _, body := range []string{"{}", "{", `{"side":"human","action":{"unit":"human0","kind":"right","to":-1}}`, `{"ply":0,"side":"human","action":{"unit":"human4","kind":"step"}}`} {
		if req("POST", path+"/turns", body).Code != 400 {
			t.Fatal(body)
		}
	}
	if req("POST", path+"/turns", `{"ply":0,"side":"human","action":{"unit":"human0","kind":"step","to":1}}`).Code != 422 {
		t.Fatal("invalid move")
	}
	const move = `{"ply":0,"side":"human","action":{"unit":"human0","kind":"right","to":-1}}`
	var wg sync.WaitGroup
	results := make(chan int, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); results <- req("POST", path+"/turns", move).Code }()
	}
	wg.Wait()
	close(results)
	counts := map[int]int{}
	for status := range results {
		counts[status]++
	}
	if counts[200] != 1 || counts[409] != 7 {
		t.Fatal(counts)
	}
	if err := json.Unmarshal(req("GET", path, "").Body.Bytes(), &s); err != nil || s.Ply != 1 || s.Side != engine.Orcs {
		t.Fatal(s, err)
	}
	var turns []engine.Turn
	if err := json.Unmarshal(req("GET", path+"/turns", "").Body.Bytes(), &turns); err != nil || len(turns) != 1 || turns[0].Shot.End != "block" {
		t.Fatal(turns, err)
	}
}

func TestMatchModes(t *testing.T) {
	mux := routes()
	post := func(path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/"+path, bytes.NewBufferString(body)))
		return w
	}
	for _, entry := range []struct {
		body string
		code int
	}{
		{`{"mode":"classic"}`, 201}, {`{"mode":"random"}`, 201}, {`{"mode":"other"}`, 400},
		{`{"mode":"tactical"}`, 422}, {`{"human":[]}`, 400},
	} {
		if res := post("matches", entry.body); res.Code != entry.code {
			t.Fatal(entry, res)
		}
	}
	a, b := post("formations", `{"side":"human"}`), post("formations", `{"side":"orc"}`)
	if a.Code != 200 || b.Code != 200 {
		t.Fatal(a, b)
	}
	check := post("formations", `{"side":"human","units":`+a.Body.String()+"}")
	if check.Code != 200 {
		t.Fatal(check)
	}
	resp := post("matches", `{"mode":"tactical","human":`+a.Body.String()+`,"orc":`+b.Body.String()+"}")
	var state snapshot
	if resp.Code != 201 || json.Unmarshal(resp.Body.Bytes(), &state) != nil || len(state.Units) != 26 || state.Ply != 0 {
		t.Fatal(resp)
	}
}

func TestBotMove(t *testing.T) {
	mux := routes()
	req := func(path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(http.MethodPost, path, bytes.NewBufferString(body)))
		return w
	}
	var s snapshot
	if json.Unmarshal(req("/api/matches", "").Body.Bytes(), &s) != nil {
		t.Fatal("no match")
	}
	path := "/api/matches/" + s.ID
	if req(path+"/bot", `{"side":"human"}`).Code != 400 || req(path+"/bot", `{"ply":1,"side":"human"}`).Code != 409 {
		t.Fatal("bad request accepted")
	}
	w := req(path+"/bot", `{"ply":0,"side":"human"}`)
	var a engine.Action
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &a) != nil {
		t.Fatal(w)
	}
	body, _ := json.Marshal(map[string]any{"ply": 0, "side": "human", "action": a})
	if req(path+"/turns", string(body)).Code != 200 {
		t.Fatal("bot move is not legal", a)
	}
}

func TestMatchWithRacesReportsAbilities(t *testing.T) {
	mux := routes()
	req := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		return w
	}
	for _, body := range []string{`{"races":{"human":"dwarf"}}`, `{"races":{"elf":"human"}}`} {
		if req(http.MethodPost, "/api/matches", body).Code != 400 {
			t.Fatal(body)
		}
	}
	var s snapshot
	w := req(http.MethodPost, "/api/matches", `{"first":"human","races":{"human":"undead","orc":"beast"}}`)
	if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &s) != nil {
		t.Fatal(w.Body.String())
	}
	if len(s.Abilities) != 2 || s.Abilities[0].Ability != engine.Cairn || s.Abilities[1].Ability != engine.Howl || s.Abilities[0].Ready {
		t.Fatalf("%+v", s.Abilities)
	}
	// A rotation may leave out the destination.
	if code := req(http.MethodPost, "/api/matches/"+s.ID+"/turns", `{"ply":0,"side":"human","action":{"unit":"human4","kind":"left"}}`).Code; code != 200 {
		t.Fatal(code)
	}
	// An ability that is not charged yet is refused like any illegal move.
	if code := req(http.MethodPost, "/api/matches/"+s.ID+"/turns", `{"ply":1,"side":"orc","action":{"unit":"human4","kind":"howl","spin":"left"}}`).Code; code != 422 {
		t.Fatal(code)
	}
}

func TestPassRoute(t *testing.T) {
	mux := routes()
	req := func(method, path, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest(method, path, bytes.NewBufferString(body)))
		return w
	}
	var s snapshot
	if json.Unmarshal(req(http.MethodPost, "/api/matches", `{"first":"human"}`).Body.Bytes(), &s) != nil {
		t.Fatal("create")
	}
	path := "/api/matches/" + s.ID + "/pass"
	if req("POST", path, `{"side":"human"}`).Code != 400 {
		t.Fatal("missing ply")
	}
	if req("POST", path, `{"ply":0,"side":"orc"}`).Code != 409 {
		t.Fatal("wrong side")
	}
	w := req("POST", path, `{"ply":0,"side":"human"}`)
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &s) != nil || s.Ply != 1 || s.Side != engine.Orcs || s.Last.Action.Kind != engine.PassKind {
		t.Fatal(w.Body.String())
	}
}
