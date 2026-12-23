package dev.pushkar.dns;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.List;

/**
 * Shows what one question costs. Start the resolver first:
 *
 * <pre>
 * go run ./cmd/server -world small
 * curl localhost:8080/address/www.example.com    3 questions to name servers
 * curl localhost:8080/address/www.example.com    0, it is in the notes
 * curl localhost:8080/address/mail.example.com   1, the way is in the notes
 * </pre>
 */
@SpringBootApplication
@RestController
public class DnsDemoApplication {

    record Result(DnsClient.Answer answer, long cost) { }

    private final DnsClient dns;
    private final DnsAdminClient admin;

    DnsDemoApplication(DnsClient dns, DnsAdminClient admin) {
        this.dns = dns;
        this.admin = admin;
    }

    @GetMapping("/address/{name}")
    Result address(@PathVariable String name) throws IOException {
        long before = admin.stats().sent();
        DnsClient.Answer answer = dns.addresses(name);
        return new Result(answer, admin.stats().sent() - before);
    }

    @GetMapping("/notes")
    List<DnsAdminClient.Note> notes() {
        return admin.notes();
    }

    @DeleteMapping("/notes")
    void forget() {
        admin.forget();
    }

    public static void main(String[] args) {
        SpringApplication.run(DnsDemoApplication.class, args);
    }
}
