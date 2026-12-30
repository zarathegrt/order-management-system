package com.example.order_service.config;

import com.example.order_service.entity.AuthProvider;
import com.example.order_service.entity.Role;
import com.example.order_service.entity.User;
import com.example.order_service.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Ensures at least one authorized ADMIN account exists in PostgreSQL on startup
 * so administrators can sign in to manage the Inventory Dashboard.
 * Credentials are configurable via ADMIN_USERNAME / ADMIN_PASSWORD env vars.
 */
@Component
public class AdminBootstrapConfig implements CommandLineRunner {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final String adminUsername;
    private final String adminEmail;
    private final String adminPassword;

    public AdminBootstrapConfig(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            @Value("${app.admin.username:admin}") String adminUsername,
            @Value("${app.admin.email:admin@orderflow.local}") String adminEmail,
            @Value("${app.admin.password:Admin@OrderFlow123}") String adminPassword) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.adminUsername = adminUsername;
        this.adminEmail = adminEmail;
        this.adminPassword = adminPassword;
    }

    @Override
    public void run(String... args) {
        if (userRepository.existsByRole(Role.ADMIN)) {
            return;
        }
        if (userRepository.existsByUsernameIgnoreCase(adminUsername)
                || userRepository.existsByEmailIgnoreCase(adminEmail)) {
            return;
        }

        User admin = new User();
        admin.setName("OrderFlow Administrator");
        admin.setUsername(adminUsername.trim().toLowerCase());
        admin.setEmail(adminEmail.trim().toLowerCase());
        admin.setPassword(passwordEncoder.encode(adminPassword));
        admin.setRole(Role.ADMIN);
        admin.setProvider(AuthProvider.LOCAL);
        userRepository.save(admin);

        System.out.printf("[Bootstrap] Created default ADMIN account (username='%s', email='%s').%n",
                admin.getUsername(), admin.getEmail());
    }
}
