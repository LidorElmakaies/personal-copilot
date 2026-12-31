package requests

type DeleteAccount struct {
	Email           string  `json:"email"`
	CurrentPassword *string `json:"currentPassword"`
}

func (b *DeleteAccount) Problems() []string {
	return append(emailProblem("email", b.Email), missing("currentPassword", b.CurrentPassword)...)
}
