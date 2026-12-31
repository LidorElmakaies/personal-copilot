package requests

type ChangeAccount struct {
	Email           string  `json:"email"`
	CurrentPassword *string `json:"currentPassword"`
	NewEmail        *string `json:"newEmail"`
	NewPassword     *string `json:"newPassword"`
}

func (b *ChangeAccount) Problems() []string {
	found := append(emailProblem("email", b.Email), missing("currentPassword", b.CurrentPassword)...)
	if b.NewEmail != nil {
		found = append(found, emailProblem("newEmail", *b.NewEmail)...)
	}
	if b.NewPassword != nil {
		found = append(found, passwordProblem("newPassword", *b.NewPassword)...)
	}
	return found
}
