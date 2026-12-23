package dev.pushkar.flags;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;

import java.util.function.Supplier;

/** Asks before every method with a {@link FeatureFlag}. The question costs no call over the network. */
@Aspect
public class FeatureFlagAspect {

    private final FlagClient flags;
    private final Supplier<User> currentUser;

    public FeatureFlagAspect(FlagClient flags, Supplier<User> currentUser) {
        this.flags = flags;
        this.currentUser = currentUser;
    }

    @Around("@annotation(flag)")
    public Object onlyIfOn(ProceedingJoinPoint method, FeatureFlag flag) throws Throwable {
        if (!flags.on(flag.value(), currentUser.get())) {
            throw new FeatureDisabledException(flag.value());
        }
        return method.proceed();
    }
}
