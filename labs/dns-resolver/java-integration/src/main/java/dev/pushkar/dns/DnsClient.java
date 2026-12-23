package dev.pushkar.dns;

import org.xbill.DNS.ARecord;
import org.xbill.DNS.DClass;
import org.xbill.DNS.Message;
import org.xbill.DNS.Name;
import org.xbill.DNS.Rcode;
import org.xbill.DNS.Record;
import org.xbill.DNS.Section;
import org.xbill.DNS.SimpleResolver;
import org.xbill.DNS.Type;

import java.io.IOException;
import java.time.Duration;
import java.util.List;

/**
 * Asks our resolver for addresses, with the library dnsjava. It uses the plain
 * {@link SimpleResolver}: the class {@code Lookup} of the same library writes
 * answers down itself, so a second question would never leave this program.
 */
public class DnsClient {

    /** "No such name" is an answer. "We do not know" is not: it can be different in a second. */
    public enum Outcome { FOUND, NO_SUCH_NAME, NO_SUCH_RECORD, UNKNOWN }

    /** The addresses, and for how many seconds they may be used. */
    public record Answer(Outcome outcome, List<String> addresses, long seconds) { }

    private final SimpleResolver resolver;

    public DnsClient(String host, int port, Duration timeout) throws IOException {
        resolver = new SimpleResolver(host);
        resolver.setPort(port);
        resolver.setTimeout(timeout);
    }

    public Answer addresses(String name) throws IOException {
        Name full = Name.fromString(name, Name.root);
        Message reply = resolver.send(Message.newQuery(Record.newRecord(full, Type.A, DClass.IN)));

        List<Record> records = reply.getSection(Section.ANSWER);
        List<String> addresses = records.stream()
                .filter(ARecord.class::isInstance)
                .map(record -> ((ARecord) record).getAddress().getHostAddress())
                .toList();
        // An alias counts too: the answer is as old as its oldest part.
        long seconds = records.stream().mapToLong(Record::getTTL).min().orElse(0);
        return new Answer(outcome(reply.getRcode(), addresses), addresses, seconds);
    }

    private static Outcome outcome(int code, List<String> addresses) {
        return switch (code) {
            case Rcode.NOERROR -> addresses.isEmpty() ? Outcome.NO_SUCH_RECORD : Outcome.FOUND;
            case Rcode.NXDOMAIN -> Outcome.NO_SUCH_NAME;
            default -> Outcome.UNKNOWN;
        };
    }
}
