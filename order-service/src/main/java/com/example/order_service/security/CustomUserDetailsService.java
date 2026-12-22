package com.example.order_service.security;

import com.example.order_service.entity.AuthProvider;
import com.example.order_service.entity.User;
import com.example.order_service.repository.UserRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

/**
 * Loads local users from PostgreSQL during username/password authentication.
 */
@Service
public class CustomUserDetailsService implements UserDetailsService {

    private final UserRepository userRepository;

    public CustomUserDetailsService(UserRepository userRepository) {
        this.userRepository = userRepository;
    }

    @Override
    public UserDetails loadUserByUsername(String identifier) throws UsernameNotFoundException {
        String trimmed = identifier == null ? "" : identifier.trim();

        User user = userRepository.findByUsernameIgnoreCase(trimmed)
                .or(() -> userRepository.findByEmailIgnoreCase(trimmed))
                .orElseThrow(() -> new UsernameNotFoundException("Invalid username or password."));

        if (user.getProvider() == AuthProvider.GOOGLE && (user.getPassword() == null || user.getPassword().isBlank())) {
            throw new UsernameNotFoundException(
                    "This account uses Google Sign-In. Please click Continue with Google."
            );
        }

        return new CustomUserDetails(user);
    }
}
