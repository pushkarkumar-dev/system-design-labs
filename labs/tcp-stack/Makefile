# make test       the tests, on every computer
# make demo       Ana sends Ben eight words, and the third one gets lost
# make tun        the part for a real network. Linux only, and it needs root to run
CC      ?= cc
CFLAGS  = -std=c11 -Wall -Wextra -Werror -pedantic -O1 -g
LIB     = src/tcp.c src/v0.c src/v1.c src/v2.c src/v3.c
DEPS    = $(LIB) src/wire.c src/tcp.h src/wire.h
SAN     = -fsanitize=address,undefined -fno-sanitize-recover=all
SYSTEM  := $(shell uname -s)

.PHONY: test demo tun clean

test: build/test build/page_test
	@./build/test
	@if [ -f tests/page_cases.txt ]; then ./build/page_test tests/page_cases.txt; else echo "skip the page: tests/page_cases.txt is missing"; fi
ifeq ($(SYSTEM),Linux)
	@$(MAKE) --no-print-directory tun
	@echo "skip tun_linux.c: built, not run (it needs root and a TUN device)"
else
	@echo "skip tun_linux.c: it needs Linux"
endif

build/test: tests/test.c $(DEPS)
	@mkdir -p build
	$(CC) $(CFLAGS) $(SAN) -o $@ tests/test.c src/wire.c $(LIB)

build/page_test: tests/page_test.c $(DEPS)
	@mkdir -p build
	$(CC) $(CFLAGS) $(SAN) -o $@ tests/page_test.c src/wire.c $(LIB)

build/demo: src/demo.c $(DEPS)
	@mkdir -p build
	$(CC) $(CFLAGS) -o $@ src/demo.c src/wire.c $(LIB)

VERSION ?= 2
LOSE    ?= 3
demo: build/demo
	@./build/demo $(VERSION) $(LOSE)

tun: build/tcp_tun

build/tcp_tun: tun_linux.c $(LIB) src/tcp.h
	@mkdir -p build
	$(CC) $(CFLAGS) -o $@ tun_linux.c $(LIB)

clean:
	rm -rf build
