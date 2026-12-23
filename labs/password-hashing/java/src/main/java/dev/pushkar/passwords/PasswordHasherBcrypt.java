package dev.pushkar.passwords;

import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

/** v1. Salt and cost stand in the row: $2a$10$salt+hash. One more cost is twice the work. */
public final class PasswordHasherBcrypt {

    private PasswordHasherBcrypt() {}

    public static PasswordEncoder withCost(int cost) {
        return new BCryptPasswordEncoder(cost);
    }
}
