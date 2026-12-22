package com.example.order_service.dto;

import com.example.order_service.entity.Role;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

/**
 * Payload accepted by POST /api/auth/login.
 * expectedRole enforces portal separation (Producer login rejects Consumer accounts and vice versa).
 */
public class LoginRequest {

    @NotBlank(message = "Username is required.")
    private String username;

    @NotBlank(message = "Password is required.")
    private String password;

    @NotNull(message = "Login portal role is required.")
    private Role expectedRole;

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }

    public Role getExpectedRole() {
        return expectedRole;
    }

    public void setExpectedRole(Role expectedRole) {
        this.expectedRole = expectedRole;
    }
}
