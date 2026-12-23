package dev.pushkar.flags;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * The method runs only for users who have the feature. For everybody else, it throws
 * {@link FeatureDisabledException}, which is a 404 in a web application.
 *
 * <p>Spring checks this when another bean calls the method. A call from inside the same class goes past it.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface FeatureFlag {

    /** The name of the flag. */
    String value();
}
