package dev.pushkar.passwords;

import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder;
import org.springframework.security.crypto.password.DelegatingPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Arrays;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PepperingPasswordEncoderTest {

    // Weak settings, so that the tests are quick. Never use them for real passwords.
    static final PasswordEncoder ARGON2 = new Argon2PasswordEncoder(16, 32, 1, 1024, 1);
    static final PasswordEncoder BCRYPT = PasswordHasherBcrypt.withCost(4);

    /** 32 times the same byte. A real pepper is random. */
    static byte[] pepper(char letter) {
        byte[] bytes = new byte[32];
        Arrays.fill(bytes, (byte) letter);
        return bytes;
    }

    /** The row that the Go lab made for "sunshine" with pepper 1 = 32 times 'a'. */
    static final String ROW_FROM_GO = "{pepper1}$argon2id$v=19$m=65536,t=3,p=4$6yqY5nhdGRqM8rHYIObxBg$AU8Mq+p/om3tXC49ChmIDeExQ91R4TkbeRRwRMMzarc";

    @Test
    void aRowFromGoOpensHere() {
        String row = ROW_FROM_GO.replace("{pepper1}", "");
        PasswordEncoder same = new PepperingPasswordEncoder(PasswordHasherArgon2.recommended(), pepper('a'));
        PasswordEncoder other = new PepperingPasswordEncoder(PasswordHasherArgon2.recommended(), pepper('b'));
        assertTrue(same.matches("sunshine", row));
        assertFalse(same.matches("Sunshine", row));
        assertFalse(other.matches("sunshine", row));
        assertFalse(same.upgradeEncoding(row), "both sides use the same settings");
    }

    @Test
    void wrongPasswordFails() {
        PasswordEncoder encoder = new PepperingPasswordEncoder(ARGON2, pepper('a'));
        String row = encoder.encode("right");
        assertTrue(encoder.matches("right", row));
        assertFalse(encoder.matches("wrong", row));
        assertNotEquals(row, encoder.encode("right"), "every row has its own salt");
    }

    @Test
    void pepperMismatchFails() {
        String row = new PepperingPasswordEncoder(ARGON2, pepper('a')).encode("sunshine");
        assertFalse(new PepperingPasswordEncoder(ARGON2, pepper('b')).matches("sunshine", row));
        assertFalse(ARGON2.matches("sunshine", row), "a thief with the row and no pepper");
    }

    @Test
    void aShortPepperIsRefused() {
        assertThrows(IllegalArgumentException.class, () -> new PepperingPasswordEncoder(ARGON2, "secret".getBytes()));
    }

    static PasswordEncoder newRowsGet(String mark, Map<String, PasswordEncoder> encoders) {
        return new DelegatingPasswordEncoder(mark, encoders);
    }

    static final Map<String, PasswordEncoder> ENCODERS = Map.of(
            "bcrypt", BCRYPT,
            "pepper1", new PepperingPasswordEncoder(ARGON2, pepper('a')),
            "pepper2", new PepperingPasswordEncoder(ARGON2, pepper('b')));

    @Test
    void pepperRotationOldHashStillVerifies() {
        String old = newRowsGet("pepper1", ENCODERS).encode("sunshine");
        PasswordEncoder now = newRowsGet("pepper2", ENCODERS);
        assertTrue(now.matches("sunshine", old));
        assertTrue(now.upgradeEncoding(old));
        String fresh = now.encode("sunshine");
        assertTrue(fresh.startsWith("{pepper2}$argon2id$"));
        assertFalse(now.upgradeEncoding(fresh));
    }

    /** Spring doesn't say "wrong password" here. It throws, and the user sees an error page. */
    @Test
    void withoutItsPepperARowCannotOpen() {
        String old = newRowsGet("pepper1", ENCODERS).encode("sunshine");
        PasswordEncoder tooEarly = newRowsGet("pepper2", Map.of("pepper2", ENCODERS.get("pepper2")));
        assertThrows(IllegalArgumentException.class, () -> tooEarly.matches("sunshine", old));
    }

    @Test
    void upgradeEncodingReturnsTrueForBcryptWhenEncoderIsArgon2() {
        String old = "{bcrypt}" + BCRYPT.encode("sunshine");
        PasswordEncoder now = newRowsGet("pepper1", ENCODERS);
        assertTrue(now.matches("sunshine", old));
        assertTrue(now.upgradeEncoding(old));
        assertTrue(PasswordHasherBcrypt.withCost(5).upgradeEncoding(BCRYPT.encode("sunshine")), "a higher cost");
    }

    @Test
    void delegatingPasswordEncoderReadsFormatPrefix() {
        PasswordEncoder now = newRowsGet("pepper1", ENCODERS);
        String argon2 = now.encode("sunshine");
        String bcrypt = "{bcrypt}" + BCRYPT.encode("football");
        assertTrue(now.matches("sunshine", argon2));
        assertTrue(now.matches("football", bcrypt));
        assertFalse(now.matches("football", argon2));
        assertFalse(now.matches("sunshine", bcrypt));
    }

    /** The trap: bcrypt reads 72 bytes. Spring makes no row from more, but when it compares it drops the rest without a word. */
    @Test
    void aPepperWrittenBehindALongPasswordIsNeverRead() {
        String password = "a".repeat(72);
        assertThrows(IllegalArgumentException.class, () -> BCRYPT.encode(password + "the real pepper"));
        assertTrue(BCRYPT.matches(password + "any other text", BCRYPT.encode(password)));

        String mixed = new PepperingPasswordEncoder(BCRYPT, pepper('a')).encode(password);
        assertFalse(new PepperingPasswordEncoder(BCRYPT, pepper('b')).matches(password, mixed));
    }

    @Test
    void theSettingsAreTheOnesFromGo() {
        String row = PasswordHasherArgon2.recommended().encode("sunshine");
        assertEquals("$argon2id$v=19$m=65536,t=3,p=4", row.substring(0, row.indexOf('$', 24)));
    }
}
