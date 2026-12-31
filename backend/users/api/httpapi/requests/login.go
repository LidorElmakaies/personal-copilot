package requests

type Login struct {
	Email    string  `json:"email"`
	Password *string `json:"password"`
}

func (b *Login) Problems() []string {
	return append(emailProblem("email", b.Email), missing("password", b.Password)...)
}
