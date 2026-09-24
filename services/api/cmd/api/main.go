package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"github.com/go-chi/chi/v5"
)

type task struct {
	ID           string    `json:"id"`
	Kind         string    `json:"kind"`
	Status       string    `json:"status"`
	AIEnabled    bool      `json:"aiEnabled"`
	InputSummary string    `json:"inputSummary,omitempty"`
	CreatedAt    time.Time `json:"createdAt"`
	UpdatedAt    time.Time `json:"updatedAt"`
}

type createTaskRequest struct {
	Kind         string `json:"kind"`
	AIEnabled    bool   `json:"aiEnabled"`
	InputSummary string `json:"inputSummary"`
}

type taskStore struct {
	mu    sync.RWMutex
	tasks map[string]task
}

var allowedKinds = map[string]struct{}{
	"chart": {}, "text-graph": {}, "analysis": {}, "citation": {},
	"document-check": {}, "literature-search": {}, "source-compare": {},
}

const maxCitationUploadBytes = 11 * 1024 * 1024

func main() {
	logger := slog.New(slog.NewTextHandler(os.Stdout, nil))
	store := &taskStore{tasks: make(map[string]task)}
	router := chi.NewRouter()
	router.Use(corsMiddleware)
	workerURL := os.Getenv("PAPERT_WORKER_URL")
	if workerURL == "" {
		workerURL = "http://127.0.0.1:8090"
	}
	workerTarget, err := url.Parse(workerURL)
	if err != nil || workerTarget.Scheme == "" || workerTarget.Host == "" {
		logger.Error("invalid worker URL", "url", workerURL)
		os.Exit(1)
	}
	router.Get("/healthz", healthHandler)
	router.Get("/api/v1/tasks", store.list)
	router.Post("/api/v1/tasks", store.create)
	router.Get("/api/v1/tasks/{id}", store.get)
	router.Post("/api/v1/citation-check", citationCheckProxy(workerTarget, logger))

	addr := os.Getenv("PAPERT_API_ADDR")
	if addr == "" {
		addr = ":8080"
	}
	server := &http.Server{Addr: addr, Handler: router, ReadHeaderTimeout: 5 * time.Second}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownCtx); err != nil {
			logger.Error("server shutdown failed", "error", err)
		}
	}()

	logger.Info("paperT api started", "addr", addr)
	if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		logger.Error("server stopped", "error", err)
		os.Exit(1)
	}
}

func citationCheckProxy(target *url.URL, logger *slog.Logger) http.HandlerFunc {
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, err error) {
		logger.Warn("citation check worker unavailable", "error", err)
		writeError(w, http.StatusBadGateway, "文档检查服务暂不可用，请确认 Worker 已启动后重试。")
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if r.ContentLength > maxCitationUploadBytes {
			writeError(w, http.StatusRequestEntityTooLarge, "DOCX 文件不能大于 10 MB。")
			return
		}
		proxy.ServeHTTP(w, r)
	}
}

func healthHandler(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{
		"status":  "ok",
		"service": "api",
		"time":    time.Now().UTC().Format(time.RFC3339),
	})
}

func (s *taskStore) list(w http.ResponseWriter, _ *http.Request) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	items := make([]task, 0, len(s.tasks))
	for _, item := range s.tasks {
		items = append(items, item)
	}
	writeJSON(w, http.StatusOK, items)
}

func (s *taskStore) create(w http.ResponseWriter, r *http.Request) {
	var input createTaskRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&input); err != nil {
		writeError(w, http.StatusBadRequest, "请求体不是有效 JSON")
		return
	}
	input.Kind = strings.TrimSpace(input.Kind)
	if _, ok := allowedKinds[input.Kind]; !ok {
		writeError(w, http.StatusBadRequest, "不支持的任务类型")
		return
	}
	now := time.Now().UTC()
	id, err := newID()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "无法创建任务")
		return
	}
	item := task{ID: id, Kind: input.Kind, Status: "queued", AIEnabled: input.AIEnabled, InputSummary: input.InputSummary, CreatedAt: now, UpdatedAt: now}
	s.mu.Lock()
	s.tasks[item.ID] = item
	s.mu.Unlock()
	writeJSON(w, http.StatusCreated, item)
}

func (s *taskStore) get(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	s.mu.RLock()
	item, ok := s.tasks[id]
	s.mu.RUnlock()
	if !ok {
		writeError(w, http.StatusNotFound, "任务不存在")
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func newID() (string, error) {
	buffer := make([]byte, 12)
	if _, err := rand.Read(buffer); err != nil {
		return "", err
	}
	return hex.EncodeToString(buffer), nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}
