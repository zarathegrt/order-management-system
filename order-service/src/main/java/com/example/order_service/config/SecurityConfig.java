package com.example.order_service.config;

import com.example.order_service.security.OAuth2AuthenticationFailureHandler;
import com.example.order_service.security.OAuth2AuthenticationSuccessHandler;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;
import java.util.Map;

/**
 * Central Spring Security configuration:
 * - BCrypt password hashing
 * - Role-based access control (PRODUCER vs CONSUMER)
 * - Secure session management & cookie-based CSRF protection
 * - Google OAuth 2.0 Client login
 */
@Configuration
@EnableWebSecurity
@EnableMethodSecurity
public class SecurityConfig {

    private final ObjectMapper objectMapper;
    private final String frontendUrl;
    private final boolean h2ConsoleEnabled;

    public SecurityConfig(
            ObjectMapper objectMapper,
            @Value("${app.frontend-url:http://localhost:5173}") String frontendUrl,
            @Value("${spring.h2.console.enabled:false}") boolean h2ConsoleEnabled) {
        this.objectMapper = objectMapper;
        this.frontendUrl = frontendUrl;
        this.h2ConsoleEnabled = h2ConsoleEnabled;
    }

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    @Bean
    public AuthenticationManager authenticationManager(AuthenticationConfiguration config) throws Exception {
        return config.getAuthenticationManager();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(List.of(frontendUrl));
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Content-Type", "X-XSRF-TOKEN", "Authorization", "Accept"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            @Lazy OAuth2AuthenticationSuccessHandler oauth2SuccessHandler,
            @Lazy OAuth2AuthenticationFailureHandler oauth2FailureHandler) throws Exception {

        // SPA-compatible CSRF handler so React can echo the XSRF-TOKEN cookie in X-XSRF-TOKEN header
        CsrfTokenRequestAttributeHandler csrfHandler = new CsrfTokenRequestAttributeHandler();
        csrfHandler.setCsrfRequestAttributeName(null);

        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .csrf(csrf -> {
                    csrf.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                            .csrfTokenRequestHandler(csrfHandler);
                    // H2 Console uses classic form POSTs without the SPA CSRF header (local dev only)
                    if (h2ConsoleEnabled) {
                        csrf.ignoringRequestMatchers("/h2-console/**");
                    }
                })
                .headers(headers -> {
                    if (h2ConsoleEnabled) {
                        headers.frameOptions(frame -> frame.sameOrigin());
                    }
                })
                .securityContext(ctx -> ctx
                        .securityContextRepository(securityContextRepository())
                )
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
                        .sessionFixation(fixation -> fixation.changeSessionId())
                        .maximumSessions(2)
                )
                .authorizeHttpRequests(auth -> {
                    // Allow async/error re-dispatches (needed for clean SSE stream completion)
                    auth.dispatcherTypeMatchers(DispatcherType.ASYNC, DispatcherType.ERROR).permitAll()
                            .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                            .requestMatchers(
                                    "/api/auth/csrf",
                                    "/api/auth/config",
                                    "/api/auth/register",
                                    "/api/auth/login",
                                    "/api/auth/logout",
                                    "/api/auth/me",
                                    "/oauth2/**",
                                    "/login/oauth2/**",
                                    "/error"
                            ).permitAll();
                    // Allow H2 Database Console without authentication in local development only
                    if (h2ConsoleEnabled) {
                        auth.requestMatchers("/h2-console/**").permitAll();
                    }
                    // Only newly authenticated Google users (with role = null) may call this
                    auth.requestMatchers(HttpMethod.POST, "/api/auth/google/select-role").authenticated()
                            // Admin-only inventory management routes
                            .requestMatchers("/api/admin/**").hasRole("ADMIN")
                            // Active product catalogue for Producers and Admins
                            .requestMatchers(HttpMethod.GET, "/api/products", "/api/products/**").hasAnyRole("PRODUCER", "ADMIN")
                            // Producer-only routes
                            .requestMatchers("/orders", "/orders/**", "/api/producer/**").hasRole("PRODUCER")
                            // Consumer-only routes (SSE stream + history + status)
                            .requestMatchers("/api/consumer/**").hasRole("CONSUMER")
                            .anyRequest().authenticated();
                })
                .oauth2Login(oauth2 -> oauth2
                        .successHandler(oauth2SuccessHandler)
                        .failureHandler(oauth2FailureHandler)
                )
                .logout(logout -> logout
                        .logoutUrl("/api/auth/logout")
                        .invalidateHttpSession(true)
                        .clearAuthentication(true)
                        .deleteCookies("ORDERFLOW_SESSION", "XSRF-TOKEN")
                        .logoutSuccessHandler((request, response, authentication) -> {
                            response.setStatus(HttpServletResponse.SC_OK);
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            objectMapper.writeValue(
                                    response.getWriter(),
                                    Map.of("message", "Signed out successfully.")
                            );
                        })
                )
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint((request, response, authException) -> {
                            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            objectMapper.writeValue(
                                    response.getWriter(),
                                    Map.of("error", "Authentication required. Please sign in to continue.")
                            );
                        })
                        .accessDeniedHandler((request, response, accessDeniedException) -> {
                            response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                            objectMapper.writeValue(
                                    response.getWriter(),
                                    Map.of("error", "Access denied. You do not have permission to access this resource.")
                            );
                        })
                );

        return http.build();
    }
}
