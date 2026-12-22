package com.example.order_service.controller;

import com.example.order_service.dto.GoogleRoleSelectionRequest;
import com.example.order_service.dto.LoginRequest;
import com.example.order_service.dto.RegisterRequest;
import com.example.order_service.dto.UserResponse;
import com.example.order_service.entity.User;
import com.example.order_service.security.CustomUserDetails;
import com.example.order_service.service.UserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * REST endpoints for registration, Producer/Consumer login, session inspection,
 * CSRF initialization, and one-time Google OAuth role selection.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserService userService;
    private final AuthenticationManager authenticationManager;
    private final SecurityContextRepository securityContextRepository;
    private final boolean googleOAuthEnabled;

    public AuthController(
            UserService userService,
            AuthenticationManager authenticationManager,
            SecurityContextRepository securityContextRepository,
            @Value("${spring.security.oauth2.client.registration.google.client-id:not-configured}") String googleClientId,
            @Value("${spring.security.oauth2.client.registration.google.client-secret:not-configured}") String googleClientSecret) {
        this.userService = userService;
        this.authenticationManager = authenticationManager;
        this.securityContextRepository = securityContextRepository;
        this.googleOAuthEnabled = isConfigured(googleClientId) && isConfigured(googleClientSecret);
    }

    private boolean isConfigured(String value) {
        return value != null && !value.isBlank() && !"not-configured".equalsIgnoreCase(value.trim());
    }

    /**
     * Initializes the XSRF-TOKEN cookie and returns the token for SPA requests.
     */
    @GetMapping("/csrf")
    public Map<String, String> csrf(CsrfToken token) {
        Map<String, String> body = new LinkedHashMap<>();
        body.put("headerName", token.getHeaderName());
        body.put("parameterName", token.getParameterName());
        body.put("token", token.getToken());
        return body;
    }

    /**
     * Public configuration hints for the login UI.
     */
    @GetMapping("/config")
    public Map<String, Object> config() {
        return Map.of("googleOAuthEnabled", googleOAuthEnabled);
    }

    /**
     * Returns the currently authenticated user, or 401 if no active session exists.
     */
    @GetMapping("/me")
    public ResponseEntity<?> currentUser(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof CustomUserDetails principal)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Not signed in."));
        }
        User freshUser = userService.getById(principal.getId());
        return ResponseEntity.ok(UserResponse.from(freshUser));
    }

    /**
     * One-time local registration with BCrypt password hashing and duplicate email/username checks.
     */
    @PostMapping("/register")
    public ResponseEntity<Map<String, Object>> register(@Valid @RequestBody RegisterRequest request) {
        User created = userService.registerLocalUser(request);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("message", "Account created successfully. You can now sign in.");
        body.put("user", UserResponse.from(created));
        return ResponseEntity.status(HttpStatus.CREATED).body(body);
    }

    /**
     * Authenticates a Producer or Consumer user and enforces that their role matches the login portal.
     */
    @PostMapping("/login")
    public ResponseEntity<?> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {

        Authentication authenticated;
        try {
            authenticated = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(
                            request.getUsername().trim(),
                            request.getPassword()
                    )
            );
        } catch (BadCredentialsException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Invalid username or password."));
        } catch (AuthenticationException ex) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", ex.getMessage() != null ? ex.getMessage() : "Authentication failed."));
        }

        CustomUserDetails principal = (CustomUserDetails) authenticated.getPrincipal();

        // Enforce strict separation between Producer and Consumer login portals
        if (principal.getRole() != request.getExpectedRole()) {
            String expectedLabel = request.getExpectedRole().name().toLowerCase();
            String actualLabel = principal.getRole() == null
                    ? "unassigned"
                    : principal.getRole().name().toLowerCase();
            return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of(
                    "error",
                    "This account is registered as a " + actualLabel
                            + " and cannot sign in through the " + expectedLabel + " portal."
            ));
        }

        // Rotate session ID on login to protect against session fixation attacks
        if (servletRequest.getSession(false) != null) {
            servletRequest.changeSessionId();
        } else {
            servletRequest.getSession(true);
        }

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authenticated);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, servletRequest, servletResponse);

        User user = userService.getById(principal.getId());
        return ResponseEntity.ok(UserResponse.from(user));
    }

    /**
     * Completes one-time role assignment for a newly registered Google OAuth user.
     * Rejects requests if the user already has a role.
     */
    @PostMapping("/google/select-role")
    public ResponseEntity<?> selectGoogleRole(
            @Valid @RequestBody GoogleRoleSelectionRequest request,
            Authentication authentication,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {

        if (authentication == null || !(authentication.getPrincipal() instanceof CustomUserDetails principal)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("error", "Authentication required."));
        }

        User updated = userService.assignRoleOnce(principal.getId(), request.getRole());
        CustomUserDetails updatedPrincipal = new CustomUserDetails(updated);

        UsernamePasswordAuthenticationToken updatedAuth = new UsernamePasswordAuthenticationToken(
                updatedPrincipal,
                null,
                updatedPrincipal.getAuthorities()
        );

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(updatedAuth);
        SecurityContextHolder.setContext(context);
        securityContextRepository.saveContext(context, servletRequest, servletResponse);

        return ResponseEntity.ok(UserResponse.from(updated));
    }
}
