package com.example.order_service.dto;

import com.example.order_service.entity.Role;
import jakarta.validation.constraints.NotNull;

/**
 * Payload used once by a newly signed-in Google OAuth user to choose their permanent role.
 */
public class GoogleRoleSelectionRequest {

    @NotNull(message = "Please choose either PRODUCER or CONSUMER.")
    private Role role;

    public Role getRole() {
        return role;
    }

    public void setRole(Role role) {
        this.role = role;
    }
}
