package dev.pushkar.oauth;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

/** Whose photos? The token says it, never the address: "/photos?user=bob" would be an open door. */
@RestController
@RequestMapping("/photos")
public class PhotoController {

    private final Map<String, List<String>> photos = new ConcurrentHashMap<>();

    public PhotoController() {
        photos.put("alice", new CopyOnWriteArrayList<>(List.of("beach.jpg", "dog.jpg")));
        photos.put("bob", new CopyOnWriteArrayList<>(List.of("bicycle.jpg")));
    }

    @GetMapping
    List<String> list(@AuthenticationPrincipal Jwt token) {
        return photosOf(token);
    }

    @DeleteMapping("/{name}")
    ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt token, @PathVariable String name) {
        boolean wasThere = photosOf(token).remove(name);
        return ResponseEntity.status(wasThere ? HttpStatus.NO_CONTENT : HttpStatus.NOT_FOUND).build();
    }

    private List<String> photosOf(Jwt token) {
        return photos.computeIfAbsent(token.getSubject(), user -> new CopyOnWriteArrayList<>());
    }
}
