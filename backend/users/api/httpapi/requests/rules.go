package requests

import (
	"personal-copilot/users/models"
)

func emailProblem(field, value string) []string {
	if models.ValidEmail(value) {
		return nil
	}
	return []string{field + " must be an email address"}
}

func passwordProblem(field, value string) []string {
	if models.ValidPassword(value) {
		return nil
	}
	return []string{field + " must be at least 8 characters"}
}

func missing(field string, value *string) []string {
	if value != nil {
		return nil
	}
	return []string{field + " is required"}
}
