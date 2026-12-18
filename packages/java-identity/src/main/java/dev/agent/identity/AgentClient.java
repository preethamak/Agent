package dev.agent.identity;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jwt.SignedJWT;
import com.nimbusds.oauth2.sdk.*;
import com.nimbusds.oauth2.sdk.auth.PrivateKeyJWT;
import com.nimbusds.oauth2.sdk.http.HTTPRequest;
import com.nimbusds.oauth2.sdk.http.HTTPResponse;
import com.nimbusds.oauth2.sdk.id.ClientID;
import com.nimbusds.oauth2.sdk.id.Issuer;
import com.nimbusds.oauth2.sdk.id.State;
import com.nimbusds.oauth2.sdk.pkce.CodeChallengeMethod;
import com.nimbusds.oauth2.sdk.pkce.CodeVerifier;
import com.nimbusds.oauth2.sdk.util.JSONObjectUtils;
import com.nimbusds.oauth2.sdk.util.URLUtils;
import com.nimbusds.openid.connect.sdk.AuthenticationRequest;
import com.nimbusds.openid.connect.sdk.Nonce;
import com.nimbusds.openid.connect.sdk.OIDCTokenResponse;
import com.nimbusds.openid.connect.sdk.Prompt;
import com.nimbusds.openid.connect.sdk.validators.IDTokenValidator;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFileAttributes;
import java.security.KeyFactory;
import java.security.interfaces.ECPrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.regex.Pattern;

/** Server client for the local development issuer. Keep the transaction server-side. */
public final class AgentClient {
    private static final Pattern ORIGIN = Pattern.compile(
        "https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}");
    private final String issuer;
    private final URI token;

    // The origins are startup configuration. Never derive either from a redirect.
    private static String configuredIssuer() {
        String console = System.getenv("AGENT_PILOT_ORIGIN");
        String value = System.getenv("AGENT_PILOT_ISSUER");
        if (console == null && value == null) return "http://127.0.0.1:4310";
        if ("1".equals(System.getenv("AGENT_TEST_DB"))
            && "https://localhost:3210".equals(console)
            && "https://127.0.0.1:4310".equals(value)) return value;
        require(console != null && value != null && !console.equals(value));
        for (String origin : List.of(console, value)) {
            require(origin.length() <= 261 && ORIGIN.matcher(origin).matches()
                && !origin.endsWith(".localhost"));
        }
        return value;
    }

    private static final Pattern CALLBACK = Pattern.compile(
        "http://127\\.0\\.0\\.(?:[4-9]|[1-9][0-9]):[1-9][0-9]{3,4}(?:/[A-Za-z0-9_-]+)+");

    private final ClientID id;
    private final ECPrivateKey key;
    private final URI callback;

    public record Identity(String issuer, String subject) {
        @Override public String toString() { return "Agent identity"; }
    }

    public record Transaction(String verifier, String state, String nonce, long expires) {
        @Override public String toString() { return "Agent sign-in transaction"; }
    }

    public record Login(URI location, Transaction transaction) {
        @Override public String toString() { return "Agent sign-in"; }
    }

    public static final class SignInException extends Exception {
        private SignInException(String message) { super(message); }
    }

    private AgentClient(String clientId, URI callback, ECPrivateKey key) {
        this.id = new ClientID(clientId);
        this.callback = callback;
        this.key = key;
        this.issuer = configuredIssuer();
        this.token = URI.create(issuer + "/token");
    }

    private static void require(boolean ok) {
        if (!ok) throw new IllegalArgumentException("Invalid local sign-in");
    }

    private static void checkPrivate(Path path, boolean directory) throws Exception {
        var attrs = Files.readAttributes(path, PosixFileAttributes.class, LinkOption.NOFOLLOW_LINKS);
        require(directory ? attrs.isDirectory() : attrs.isRegularFile() && attrs.size() <= 8192);
        require(attrs.owner().getName().equals(System.getProperty("user.name")));
        require(attrs.permissions().stream().allMatch(p -> p.name().startsWith("OWNER_")));
    }

    /** Use a fixed client ID and a trusted application directory chosen at startup. */
    public static AgentClient connectLocal(Path home, String clientId) throws SignInException {
        try {
            require(clientId.matches("[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}"));
            Path dir = home.resolve("websites").resolve(clientId);
            Path file = dir.resolve("client.json");
            checkPrivate(dir, true);
            checkPrivate(file, false);
            var config = JSONObjectUtils.parse(Files.readString(file));
            require(clientId.equals(config.get("id")));
            String address = JSONObjectUtils.getString(config, "callback");
            require(address.length() <= 180);
            URI callback = URI.create(address);
            if (address.startsWith("https://")) {
                String host = callback.getHost();
                require(configuredIssuer().startsWith("https://") && host != null
                    && ORIGIN.matcher("https://" + host).matches()
                    && address.equals("https://" + host + "/auth/agent/callback")
                    && !host.matches(".*[.](localhost|internal|local|test|invalid|example|onion|arpa)")
                    && !host.startsWith("xn--") && !host.contains(".xn--"));
            } else {
                require(CALLBACK.matcher(address).matches());
                require(callback.getPort() >= 1024 && callback.getPort() <= 65535);
            }
            require(!List.of("/workspace", "/pending", "/logout", "/auth/agent/start")
                .contains(callback.getPath()));
            String pem = JSONObjectUtils.getString(config, "pem")
                .replace("-----BEGIN PRIVATE KEY-----", "")
                .replace("-----END PRIVATE KEY-----", "");
            var encoded = new PKCS8EncodedKeySpec(Base64.getMimeDecoder().decode(pem));
            var key = (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(encoded);
            require(key.getParams().getCurve().getField().getFieldSize() == 256);
            return new AgentClient(clientId, callback, key);
        } catch (Exception ex) {
            throw new SignInException("Check the local website registration");
        }
    }

    public URI callback() { return callback; }

    public Login start() {
        var verifier = new CodeVerifier();
        var state = new State(32);
        var nonce = new Nonce(32);
        var auth = new AuthenticationRequest.Builder(ResponseType.CODE, new Scope("openid"), id, callback)
            .endpointURI(URI.create(issuer + "/auth"))
            .state(state).nonce(nonce).prompt(Prompt.Type.LOGIN)
            .codeChallenge(verifier, CodeChallengeMethod.S256).build();
        var tx = new Transaction(verifier.getValue(), state.getValue(), nonce.getValue(),
            Instant.now().plusSeconds(120).toEpochMilli());
        return new Login(auth.toURI(), tx);
    }

    private static HTTPResponse send(HTTPRequest request) throws Exception {
        request.setConnectTimeout(5000);
        request.setReadTimeout(5000);
        request.setFollowRedirects(false);
        var response = request.send();
        require(response.getStatusCode() == 200);
        return response;
    }

    /** Consume the website's one-time browser binding before calling this method. */
    public Identity finish(URI current, Transaction tx) throws SignInException {
        try {
            require(tx.expires() > System.currentTimeMillis() && !tx.nonce().isBlank()
                && !tx.state().isBlank() && !tx.verifier().isBlank());
            require(current.getRawFragment() == null && current.toString().startsWith(callback + "?"));
            var params = URLUtils.parseParameters(current.getRawQuery());
            require(params.values().stream().allMatch(items -> items.size() == 1));
            require(!params.containsKey("error") && List.of(tx.state()).equals(params.get("state")));
            require(List.of(issuer).equals(params.get("iss")));
            var code = new AuthorizationCode(params.get("code").get(0));
            var grant = new AuthorizationCodeGrant(code, callback, new CodeVerifier(tx.verifier()));
            var auth = new PrivateKeyJWT(id, token, JWSAlgorithm.ES256, key, null, null);
            var response = send(new TokenRequest(token, auth, grant).toHTTPRequest());
            var tokens = OIDCTokenResponse.parse(response).getOIDCTokens();
            var jwt = (SignedJWT) tokens.getIDToken();
            require(JWSAlgorithm.RS256.equals(jwt.getHeader().getAlgorithm()));
            var jwks = send(new HTTPRequest(HTTPRequest.Method.GET, URI.create(issuer + "/jwks")));
            var validator = new IDTokenValidator(new Issuer(issuer), id, JWSAlgorithm.RS256,
                JWKSet.parse(jwks.getContent()));
            validator.setMaxClockSkew(0);
            var claims = validator.validate(jwt, new Nonce(tx.nonce()));
            require(claims.getAudience().size() == 1
                && id.getValue().equals(claims.getAudience().get(0).getValue()));
            require("agent".equals(claims.getClaim("actor_type")));
            String subject = claims.getSubject().getValue();
            require(!subject.isBlank());
            return new Identity(issuer, subject);
        } catch (Exception ex) {
            // Never include callback queries or token responses in application logs.
            throw new SignInException("Agent sign-in unavailable");
        }
    }
}
