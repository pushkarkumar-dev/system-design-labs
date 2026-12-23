package dev.pushkar.passwords;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

/** The whole login. The table has a row from Go with pepper 1, and new rows get pepper 2. */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LoginTest {

    @Autowired
    TestRestTemplate http;

    @MockitoSpyBean
    PasswordEncoder encoder;

    @DynamicPropertySource
    static void settings(DynamicPropertyRegistry settings) throws IOException {
        Path table = Files.createTempFile("users", ".json");
        table.toFile().deleteOnExit();
        Files.writeString(table, """
                {"ana": "%s"}""".formatted(PepperingPasswordEncoderTest.ROW_FROM_GO));
        settings.add("app.table", table::toString);
        settings.add("app.peppers.1", () -> "61".repeat(32)); // 'a'
        settings.add("app.peppers.2", () -> "62".repeat(32)); // 'b'
    }

    ResponseEntity<String> logIn(String name, String password) {
        return http.withBasicAuth(name, password).getForEntity("/me", String.class);
    }

    @Test
    void theFirstLoginMovesTheRowToTheNewPepper() {
        assertThat(logIn("ana", "sunshine").getBody()).contains("\"name\":\"ana\"", "\"row\":\"{pepper2}\"");
        assertThat(logIn("ana", "sunshine").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(logIn("ana", "wrong").getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    /** Spring does by itself what "nobody" does in Go: the time doesn't tell who has an account. */
    @Test
    void anUnknownNameIsAsMuchWorkAsAKnownOne() {
        assertThat(logIn("nobody", "a guess").getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        verify(encoder, times(1)).matches(eq("a guess"), any());
    }

    @Test
    void withoutAPepperItDoesNotStart() {
        assertThatThrownBy(() -> new SpringApplicationBuilder(PasswordHashingDemoApplication.class)
                .properties("server.port=0").run("--app.peppers.1=", "--app.peppers.2=").close())
                .rootCause().hasMessageStartingWith("no pepper");
    }
}
