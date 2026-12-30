package com.example.order_service.security;

import com.example.order_service.entity.Role;
import com.example.order_service.entity.User;
import com.example.order_service.service.UserService;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

/**
 * Completes Google OAuth 2.0 sign-in:
 * - Recognizes returning Google accounts without duplicating or changing roles.
 * - Creates first-time Google accounts with no role yet and redirects them to role selection.
 * - Stores CustomUserDetails in the HTTP session so all security rules work identically to local login.
 */
@Component
public class OAuth2AuthenticationSuccessHandler implements AuthenticationSuccessHandler {

    private final UserService userService;
    private final SecurityContextRepository securityContextRepository;
    private final String frontendUrl;

    public OAuth2AuthenticationSuccessHandler(
            UserService userService,
            SecurityContextRepository securityContextRepository,
            @Value("${app.frontend-url:http://localhost:5173}") String frontendUrl) {
        this.userService = userService;
        this.securityContextRepository = securityContextRepository;
        this.frontendUrl = frontendUrl;
    }

    @Override
    public void onAuthenticationSuccess(
            HttpServletRequest request,
            HttpServletResponse response,
            Authentication authentication) throws IOException, ServletException {

        OAuth2User oauth2User = (OAuth2User) authentication.getPrincipal();
        String providerId = oauth2User.getAttribute("sub");
        String email = oauth2User.getAttribute("email");
        String name = oauth2User.getAttribute("name");

        try {
            User user = userService.findOrCreateGoogleUser(providerId, email, name);
            CustomUserDetails userDetails = new CustomUserDetails(user);

            UsernamePasswordAuthenticationToken sessionAuth = new UsernamePasswordAuthenticationToken(
                    userDetails,
                    null,
                    userDetails.getAuthorities()
            );

            SecurityContext context = SecurityContextHolder.createEmptyContext();
            context.setAuthentication(sessionAuth);
            SecurityContextHolder.setContext(context);
            securityContextRepository.saveContext(context, request, response);

            if (user.getRole() == null) {
                response.sendRedirect(frontendUrl + "/complete-google-signup");
            } else if (user.getRole() == Role.ADMIN) {
                response.sendRedirect(frontendUrl + "/admin/inventory");
            } else if (user.getRole() == Role.PRODUCER) {
                response.sendRedirect(frontendUrl + "/producer/dashboard");
            } else {
                response.sendRedirect(frontendUrl + "/consumer/dashboard");
            }
        } catch (Exception ex) {
            // Clear partial OAuth session if account linking failed (e.g. duplicate email with LOCAL provider)
            SecurityContextHolder.clearContext();
            if (request.getSession(false) != null) {
                request.getSession(false).invalidate();
            }
            String encoded = URLEncoder.encode(ex.getMessage(), StandardCharsets.UTF_8);
            response.sendRedirect(frontendUrl + "/login/producer?oauthError=" + encoded);
        }
    }
}
