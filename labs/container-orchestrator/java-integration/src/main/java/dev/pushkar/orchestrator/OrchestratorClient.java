package dev.pushkar.orchestrator;

import io.fabric8.kubernetes.api.model.Pod;
import io.fabric8.kubernetes.api.model.apps.DeploymentBuilder;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.dsl.NonDeletingOperation;
import io.fabric8.kubernetes.client.readiness.Readiness;

import java.util.List;

/**
 * Says what is wanted, and looks at what runs. There is nothing in here that is
 * special for this lab: the same class works with a real Kubernetes.
 */
public class OrchestratorClient {

    private final KubernetesClient kubernetes;

    public OrchestratorClient(KubernetesClient kubernetes) {
        this.kubernetes = kubernetes;
    }

    /** Writes down what is wanted, and returns at once. The pods come later: that is the robot's work. */
    public void want(String name, String image, int replicas) {
        var deployment = new DeploymentBuilder()
                .withNewMetadata().withName(name).addToLabels("app", name).endMetadata()
                .withNewSpec()
                .withReplicas(replicas)
                .withNewSelector().addToMatchLabels("app", name).endSelector()
                .withNewStrategy().withType("RollingUpdate").withNewRollingUpdate()
                .withNewMaxSurge(1).withNewMaxUnavailable(1)
                .endRollingUpdate().endStrategy()
                .withNewTemplate()
                .withNewMetadata().addToLabels("app", name).endMetadata()
                .withNewSpec().addNewContainer().withName(name).withImage(image).endContainer().endSpec()
                .endTemplate()
                .endSpec()
                .build();
        kubernetes.apps().deployments().resource(deployment).createOr(NonDeletingOperation::update);
    }

    public List<Pod> pods(String name) {
        return kubernetes.pods().withLabel("app", name).list().getItems();
    }

    public void kill(String pod) {
        kubernetes.pods().withName(pod).delete();
    }

    /**
     * True when exactly these pods run, and all of them answer. It asks the pods
     * and not the deployment: the numbers there can still be those of before.
     */
    public boolean isDone(String name, String image, int replicas) {
        var pods = pods(name);
        return pods.size() == replicas
                && pods.stream().allMatch(pod -> Readiness.isPodReady(pod) && image(pod).equals(image));
    }

    public static String image(Pod pod) {
        return pod.getSpec().getContainers().get(0).getImage();
    }
}
