package dev.pushkar.cicd;

import org.springframework.web.client.RestClient;

/** Sends pipelines to the Go runner of this lab. */
public class CicdClient {

    private final RestClient http;

    public CicdClient(RestClient http) {
        this.http = http;
    }

    /**
     * Runs a pipeline and waits for the report. A step that fails is not an exception: the report says so.
     *
     * @throws org.springframework.web.client.HttpClientErrorException.BadRequest when the runner refuses the pipeline,
     *         for example because its steps wait for each other in a circle
     */
    public Report run(Pipeline pipeline) {
        return http.post().uri("/pipelines").body(pipeline).retrieve().body(Report.class);
    }

    /** Reads the report of an old run again. The runner keeps the last hundred. */
    public Report report(String id) {
        return http.get().uri("/pipelines/{id}", id).retrieve().body(Report.class);
    }
}
