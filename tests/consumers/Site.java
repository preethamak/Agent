import com.nimbusds.oauth2.sdk.util.JSONObjectUtils;
import dev.agent.identity.AgentClient;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Map;

class Site {
    public static void main(String[] args) {
        try {
            var input = new String(System.in.readAllBytes(), StandardCharsets.UTF_8);
            var request = JSONObjectUtils.parse(input);
            var client = AgentClient.connectLocal(Path.of(System.getenv("AGENT_TEST_HOME")),
                (String) request.get("id"));
            var result = switch ((String) request.get("op")) {
                case "start" -> {
                    var login = client.start();
                    var tx = login.transaction();
                    yield Map.<String, Object>of("location", login.location().toString(),
                        "transaction", Map.of("verifier", tx.verifier(), "state", tx.state(),
                            "nonce", tx.nonce(), "expires", tx.expires()));
                }
                case "finish" -> {
                    var tx = JSONObjectUtils.getJSONObject(request, "transaction");
                    var flow = new AgentClient.Transaction((String) tx.get("verifier"),
                        (String) tx.get("state"), (String) tx.get("nonce"),
                        ((Number) tx.get("expires")).longValue());
                    var identity = client.finish(URI.create((String) request.get("current")), flow);
                    yield Map.<String, Object>of("issuer", identity.issuer(), "subject", identity.subject());
                }
                default -> Map.<String, Object>of("callback", client.callback().toString());
            };
            System.out.print(net.minidev.json.JSONObject.toJSONString(result));
        } catch (Exception ex) {
            System.err.println(ex.getClass().getSimpleName());
            System.exit(1);
        }
    }
}
