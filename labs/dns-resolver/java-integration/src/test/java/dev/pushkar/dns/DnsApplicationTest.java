package dev.pushkar.dns;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.SpringBootTest.WebEnvironment;
import org.springframework.boot.resttestclient.TestRestTemplate;
import org.springframework.boot.resttestclient.autoconfigure.AutoConfigureTestRestTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.xbill.DNS.Flags;
import org.xbill.DNS.Message;
import org.xbill.DNS.Rcode;
import org.xbill.DNS.Record;
import org.xbill.DNS.Section;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** The resolver in this test is a stand-in: one socket and one small web server. */
@AutoConfigureTestRestTemplate
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class DnsApplicationTest {

    static final AtomicInteger asked = new AtomicInteger();
    static DatagramSocket socket;
    static HttpServer admin;

    @DynamicPropertySource
    static void startTheStandIn(DynamicPropertyRegistry registry) throws IOException {
        InetAddress here = InetAddress.getLoopbackAddress();
        socket = new DatagramSocket(0, here);
        Thread answering = new Thread(DnsApplicationTest::answer);
        answering.setDaemon(true);
        answering.start();

        admin = HttpServer.create(new InetSocketAddress(here, 0), 0);
        admin.createContext("/stats", exchange -> {
            byte[] body = "{\"questions\":%d,\"sent\":%d}".formatted(asked.get(), 3 * asked.get()).getBytes();
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        admin.createContext("/notes", exchange -> {
            byte[] body = "[{\"name\":\"www.example.com.\",\"type\":1,\"says\":\"192.0.2.80\",\"seconds\":299}]".getBytes();
            boolean delete = exchange.getRequestMethod().equals("DELETE");
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(delete ? 204 : 200, delete ? -1 : body.length);
            if (!delete) {
                exchange.getResponseBody().write(body);
            }
            exchange.close();
        });
        admin.start();

        registry.add("dns-lab.host", here::getHostAddress);
        registry.add("dns-lab.port", socket::getLocalPort);
        registry.add("dns-lab.admin-url", () -> "http://127.0.0.1:" + admin.getAddress().getPort());
    }

    static void answer() {
        byte[] buffer = new byte[512];
        while (true) {
            try {
                DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                socket.receive(packet);
                asked.incrementAndGet();
                byte[] reply = reply(new Message(java.util.Arrays.copyOf(buffer, packet.getLength()))).toWire();
                socket.send(new DatagramPacket(reply, reply.length, packet.getSocketAddress()));
            } catch (IOException closed) {
                return;
            }
        }
    }

    static Message reply(Message question) throws IOException {
        Message reply = new Message(question.getHeader().getID());
        reply.getHeader().setFlag(Flags.QR);
        reply.addRecord(question.getQuestion(), Section.QUESTION);
        switch (question.getQuestion().getName().toString()) {
            case "www.shop.test." -> {
                reply.addRecord(line("www.shop.test. 300 IN CNAME www.example.com."), Section.ANSWER);
                reply.addRecord(line("www.example.com. 17 IN A 192.0.2.80"), Section.ANSWER);
            }
            case "onlymail.test." -> { }
            case "broken.test." -> reply.getHeader().setRcode(Rcode.SERVFAIL);
            default -> reply.getHeader().setRcode(Rcode.NXDOMAIN);
        }
        return reply;
    }

    static Record line(String text) throws IOException {
        String[] part = text.split(" ", 5);
        return Record.fromString(
                org.xbill.DNS.Name.fromString(part[0]), org.xbill.DNS.Type.value(part[3]),
                org.xbill.DNS.DClass.IN, Long.parseLong(part[1]), part[4], org.xbill.DNS.Name.root);
    }

    @AfterAll
    static void stop() {
        socket.close();
        admin.stop(0);
    }

    @Autowired
    TestRestTemplate browser;

    @Autowired
    DnsClient dns;

    @Autowired
    DnsAdminClient notebook;

    @Test
    void follows_an_alias_and_uses_the_shortest_time() throws IOException {
        assertThat(dns.addresses("www.shop.test"))
                .isEqualTo(new DnsClient.Answer(DnsClient.Outcome.FOUND, List.of("192.0.2.80"), 17));
    }

    @Test
    void no_such_name_is_not_the_same_as_we_do_not_know() throws IOException {
        assertThat(dns.addresses("wwww.example.com").outcome()).isEqualTo(DnsClient.Outcome.NO_SUCH_NAME);
        assertThat(dns.addresses("onlymail.test").outcome()).isEqualTo(DnsClient.Outcome.NO_SUCH_RECORD);
        assertThat(dns.addresses("broken.test").outcome()).isEqualTo(DnsClient.Outcome.UNKNOWN);
    }

    @Test
    void every_question_leaves_this_program() throws IOException {
        int before = asked.get();
        dns.addresses("www.shop.test");
        dns.addresses("www.shop.test");
        assertThat(asked.get() - before).isEqualTo(2);
    }

    @Test
    void the_demo_says_what_a_question_costs() {
        String page = browser.getForObject("/address/www.shop.test", String.class);
        assertThat(page).contains("\"addresses\":[\"192.0.2.80\"]", "\"cost\":3");
    }

    @Test
    void reads_the_notebook_and_empties_it() {
        assertThat(notebook.notes()).containsExactly(new DnsAdminClient.Note("www.example.com.", 1, "192.0.2.80", 299));
        notebook.forget();
        assertThat(notebook.stats().sent()).isEqualTo(3L * asked.get());
    }
}
