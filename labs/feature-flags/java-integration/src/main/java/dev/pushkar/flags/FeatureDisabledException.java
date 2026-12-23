package dev.pushkar.flags;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.ResponseStatus;

/** The user does not have this feature. */
@ResponseStatus(HttpStatus.NOT_FOUND)
public class FeatureDisabledException extends RuntimeException {

    public FeatureDisabledException(String flag) {
        super("the feature " + flag + " is off for this user");
    }
}
