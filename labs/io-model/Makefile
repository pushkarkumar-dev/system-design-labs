# make test builds what this system can build and runs it. epoll and io_uring are Linux, kqueue is macOS.
CC ?= cc
CFLAGS = -std=c11 -O2 -Wall -Wextra -D_GNU_SOURCE -D_DARWIN_C_SOURCE
PORT ?= 18700

SERVERS = build/v0_blocking build/v1_threaded build/v2_ready
ifeq ($(shell uname -s),Linux)
SERVERS += build/v3_io_uring
endif

all: $(SERVERS)

build/%: src/%.c src/common.h src/ready.h
	@mkdir -p build
	$(CC) $(CFLAGS) -o $@ $< -lpthread

build/test_servers build/page_test: build/%: tests/%.c tests/drive.h
	@mkdir -p build
	$(CC) $(CFLAGS) -o $@ $<

test: $(SERVERS) build/test_servers build/page_test
	PORT=$(PORT) ./build/test_servers
	PORT=$(PORT) ./build/page_test

clean:
	rm -rf build

.PHONY: all test clean
