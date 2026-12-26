package main

import (
	"encoding/json"
	"laserchess/engine"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestInitiative(t *testing.T) {
	mux := routes()
	for _, first := range []string{"human", "orc", "random", "invalid"} {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("POST", "/api/matches", strings.NewReader(`{"first":"`+first+`"}`)))
		if first == "invalid" {
			if w.Code != 400 {
				t.Fatal(w.Code)
			}
			continue
		}
		var match snapshot
		if w.Code != 201 || json.Unmarshal(w.Body.Bytes(), &match) != nil || len(match.Legal) == 0 {
			t.Fatal(w.Body.String())
		}
		if (match.Side != engine.Humans && match.Side != engine.Orcs) || (first != "random" && string(match.Side) != first) {
			t.Fatal(first, match.Side)
		}
		for _, action := range match.Legal {
			if !strings.HasPrefix(action.Unit, string(match.Side)) {
				t.Fatal(first, action)
			}
		}
	}
}
