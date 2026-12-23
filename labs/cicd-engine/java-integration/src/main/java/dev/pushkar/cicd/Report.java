package dev.pushkar.cicd;

import java.util.List;

/**
 * What the runner answers: one result for every step, in the order of the pipeline.
 *
 * @param status passed, failed or cancelled
 */
public record Report(String id, String pipeline, String status, List<Result> steps) {

    /**
     * @param status passed, failed, cancelled (stopped because another step failed) or skipped
     * @param cached the step did not run: its output is from an old run
     * @param output what the command printed: the thing that was built
     * @param log    what it wrote to stderr
     */
    public record Result(String step, String status, Boolean cached, String output, String log, Integer exit, long ms) {

        /** The runner leaves out a no and a 0. Jackson does not read a missing value into a boolean or an int. */
        public Result {
            if (cached == null) cached = false;
            if (exit == null) exit = 0;
        }
    }

    public boolean passed() {
        return "passed".equals(status);
    }
}
