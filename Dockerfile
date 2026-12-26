FROM golang:1.27-alpine AS build
WORKDIR /app
COPY go.mod .
COPY cmd ./cmd
COPY engine ./engine
RUN CGO_ENABLED=0 go build -o /arena ./cmd/arena

FROM scratch
COPY --from=build /arena /arena
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/arena"]
