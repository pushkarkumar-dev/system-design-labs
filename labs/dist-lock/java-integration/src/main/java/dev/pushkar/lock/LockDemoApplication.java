package dev.pushkar.lock;

import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.web.client.ResourceAccessException;

import java.time.Duration;
import java.util.concurrent.CompletableFuture;

/**
 * There is 100 in the account. Ana takes 10, Ben takes 20.
 *
 * Start the Go server first, in labs/dist-lock:
 *   go run ./cmd/server
 *
 * Then run this, in labs/dist-lock/java-integration:
 *   mvn spring-boot:run
 */
@SpringBootApplication
public class LockDemoApplication {

    private static final String ACCOUNT = "account";

    public static void main(String[] args) {
        SpringApplication.run(LockDemoApplication.class, args);
    }

    @Bean
    CommandLineRunner demo(LockTemplate locks, GuardedStore store) {
        return args -> {
            try {
                bothAtTheSameTime(locks, store);
                anaStandsStill(locks, store);
            } catch (ResourceAccessException away) {
                System.out.println("the lock server is away. Without the lock nobody touches the account");
            }
        };
    }

    private void bothAtTheSameTime(LockTemplate locks, GuardedStore store) {
        fill(locks, store);
        var ana = CompletableFuture.runAsync(() -> take(locks, store, 10));
        var ben = CompletableFuture.runAsync(() -> take(locks, store, 20));
        CompletableFuture.allOf(ana, ben).join();
        System.out.println("both at the same time: " + balance(locks, store));
    }

    /** The lock of Ana lasts 300 ms, but she waits until Ben has had his turn. */
    private void anaStandsStill(LockTemplate locks, GuardedStore store) {
        fill(locks, store);
        try {
            locks.run(ACCOUNT, Duration.ofMillis(300), token -> {
                int balance = store.read(ACCOUNT, token);
                System.out.println("Ana has token " + token + ", reads " + balance + " and stands still");
                take(locks, store, 20);
                System.out.println("Ben has taken 20 in the meantime");
                store.save(ACCOUNT, token, balance - 10);
                return null;
            });
        } catch (LockStolenException stolen) {
            System.out.println("Ana cannot save her " + (100 - 10) + ": " + stolen.getMessage());
            take(locks, store, 10);
            System.out.println("Ana starts again from the beginning: " + balance(locks, store));
        }
    }

    private static void take(LockTemplate locks, GuardedStore store, int amount) {
        locks.run(ACCOUNT, token -> {
            int balance = store.read(ACCOUNT, token);
            store.save(ACCOUNT, token, balance - amount);
            return null;
        });
    }

    private static void fill(LockTemplate locks, GuardedStore store) {
        locks.run(ACCOUNT, token -> {
            store.save(ACCOUNT, token, 100);
            return null;
        });
    }

    private static int balance(LockTemplate locks, GuardedStore store) {
        return locks.run(ACCOUNT, token -> store.read(ACCOUNT, token));
    }
}
