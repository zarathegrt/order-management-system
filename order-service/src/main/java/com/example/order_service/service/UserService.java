package com.example.order_service.service;

import com.example.order_service.dto.RegisterRequest;
import com.example.order_service.entity.AuthProvider;
import com.example.order_service.entity.Role;
import com.example.order_service.entity.User;
import com.example.order_service.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;
import java.util.Optional;

/**
 * Handles user registration, duplicate prevention, BCrypt hashing,
 * and Google OAuth 2.0 account provisioning with immutable roles.
 */
@Service
public class UserService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public UserService(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Transactional
    public User registerLocalUser(RegisterRequest request) {
        if (request.getRole() == Role.ADMIN) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Administrator accounts cannot be self-registered."
            );
        }
        String normalizedUsername = request.getUsername().trim().toLowerCase(Locale.ROOT);
        String normalizedEmail = request.getEmail().trim().toLowerCase(Locale.ROOT);

        if (userRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "An account with this email address already exists."
            );
        }

        if (userRepository.existsByUsernameIgnoreCase(normalizedUsername)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "This username is already taken. Please choose another username."
            );
        }

        User user = new User();
        user.setName(request.getName().trim());
        user.setUsername(normalizedUsername);
        user.setEmail(normalizedEmail);
        // Hash password using BCrypt; never store plain text.
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        user.setRole(request.getRole());
        user.setProvider(AuthProvider.LOCAL);

        return userRepository.save(user);
    }

    /**
     * Finds an existing Google account without changing its role, or creates a new
     * pending Google account (role = null) so the user can choose a role once.
     */
    @Transactional
    public User findOrCreateGoogleUser(String providerId, String email, String name) {
        if (providerId == null || providerId.isBlank() || email == null || email.isBlank()) {
            throw new IllegalArgumentException("Google account did not return required profile details.");
        }

        String normalizedEmail = email.trim().toLowerCase(Locale.ROOT);
        String displayName = (name == null || name.isBlank())
                ? normalizedEmail.substring(0, normalizedEmail.indexOf('@'))
                : name.trim();
        if (displayName.length() > 100) {
            displayName = displayName.substring(0, 100);
        }

        // 1. Existing Google account matched by immutable Google "sub" ID
        Optional<User> byProvider = userRepository.findByProviderAndProviderId(AuthProvider.GOOGLE, providerId);
        if (byProvider.isPresent()) {
            return byProvider.get();
        }

        // 2. Existing account matched by email address
        Optional<User> byEmail = userRepository.findByEmailIgnoreCase(normalizedEmail);
        if (byEmail.isPresent()) {
            User existing = byEmail.get();
            if (existing.getProvider() == AuthProvider.LOCAL) {
                throw new IllegalStateException(
                        "An account with email " + normalizedEmail + " is already registered with a password. Please sign in using your username and password."
                );
            }
            if (existing.getProviderId() == null) {
                existing.setProviderId(providerId);
                return userRepository.save(existing);
            }
            return existing;
        }

        // 3. First-time Google sign-in: create account with role = null (pending role selection)
        User newUser = new User();
        newUser.setName(displayName);
        newUser.setEmail(normalizedEmail);
        newUser.setUsername(generateUniqueUsername(normalizedEmail));
        newUser.setPassword(null);
        newUser.setRole(null);
        newUser.setProvider(AuthProvider.GOOGLE);
        newUser.setProviderId(providerId);

        return userRepository.save(newUser);
    }

    /**
     * Permanently assigns a role to a newly registered Google user.
     * Prevents changing roles once already assigned.
     */
    @Transactional
    public User assignRoleOnce(Long userId, Role role) {
        if (role == Role.ADMIN) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Administrator role cannot be self-assigned."
            );
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User account not found."));

        if (user.getRole() != null) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Your role is already set to " + user.getRole() + " and cannot be changed."
            );
        }

        user.setRole(role);
        return userRepository.save(user);
    }

    @Transactional(readOnly = true)
    public User getById(Long id) {
        return userRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User account not found."));
    }

    private String generateUniqueUsername(String email) {
        String localPart = email.substring(0, email.indexOf('@'))
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9._-]", "");

        if (localPart.length() < 3) {
            localPart = "user_" + localPart;
        }
        if (localPart.length() > 40) {
            localPart = localPart.substring(0, 40);
        }

        String candidate = localPart;
        int suffix = 1;
        while (userRepository.existsByUsernameIgnoreCase(candidate)) {
            candidate = localPart + suffix;
            suffix++;
        }
        return candidate;
    }
}
