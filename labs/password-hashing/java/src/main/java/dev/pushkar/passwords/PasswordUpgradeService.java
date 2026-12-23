package dev.pushkar.passwords;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsPasswordService;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import java.io.File;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * The table of users for Spring. Spring asks for a row, checks the password with the encoder, and
 * brings a new row if the old one is out of date. In Go that is Table.LogIn.
 */
@Service
public class PasswordUpgradeService implements UserDetailsService, UserDetailsPasswordService {

    private final Map<String, String> rows = new ConcurrentHashMap<>();

    public PasswordUpgradeService(PasswordHashingConfig.Settings settings, ObjectMapper json) throws IOException {
        File table = new File(settings.table());
        if (table.exists()) {
            rows.putAll(json.readValue(table, new TypeReference<Map<String, String>>() {}));
        }
    }

    @Override
    public UserDetails loadUserByUsername(String name) {
        String row = rows.get(name);
        if (row == null) {
            throw new UsernameNotFoundException("no such user"); // Spring still computes a hash, like our "nobody"
        }
        return User.withUsername(name).password(row).roles("USER").build();
    }

    /** Only in memory: the file belongs to the Go server. */
    @Override
    public UserDetails updatePassword(UserDetails user, String newRow) {
        rows.put(user.getUsername(), newRow);
        return loadUserByUsername(user.getUsername());
    }

    /** What stands in front of the user's row: which pepper it needs. */
    String markOf(String name) {
        return rows.get(name).replaceFirst("}.*", "}");
    }
}
