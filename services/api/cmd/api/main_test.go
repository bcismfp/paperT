package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

func TestHealthHandler(t *testing.T) {
	recorder := httptest.NewRecorder()
	healthHandler(recorder, httptest.NewRequest(http.MethodGet, "/healthz", nil))
	if recorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", recorder.Code)
	}
	var body map[string]string
	if err := json.Unmarshal(recorder.Body.Bytes(), &body); err != nil {
		t.Fatalf("decode response: %v", err)
	}
	if body["status"] != "ok" || body["service"] != "api" {
		t.Fatalf("unexpected health response: %#v", body)
	}
}

func TestTaskStoreCreateAndGet(t *testing.T) {
	store := &taskStore{tasks: make(map[string]task)}
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/v1/tasks", strings.NewReader(`{"kind":"chart","aiEnabled":false}`))
	store.create(recorder, request)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", recorder.Code, recorder.Body.String())
	}
	var created task
	if err := json.Unmarshal(recorder.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created task: %v", err)
	}
	if created.ID == "" || created.Status != "queued" || created.Kind != "chart" {
		t.Fatalf("unexpected task: %#v", created)
	}

	rctx := chi.NewRouteContext()
	rctx.URLParams.Add("id", created.ID)
	getRequest := httptest.NewRequest(http.MethodGet, "/api/v1/tasks/"+created.ID, nil)
	getRequest = getRequest.WithContext(context.WithValue(getRequest.Context(), chi.RouteCtxKey, rctx))
	getRecorder := httptest.NewRecorder()
	store.get(getRecorder, getRequest)
	if getRecorder.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", getRecorder.Code)
	}
}

func TestTaskStoreRejectsUnknownKind(t *testing.T) {
	store := &taskStore{tasks: make(map[string]task)}
	recorder := httptest.NewRecorder()
	request := httptest.NewRequest(http.MethodPost, "/api/v1/tasks", strings.NewReader(`{"kind":"unknown","aiEnabled":false}`))
	store.create(recorder, request)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", recorder.Code)
	}
}
