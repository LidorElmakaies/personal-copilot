package requests

type Register struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	Details
}

func (b *Register) Problems() []string {
	found := append(emailProblem("email", b.Email), passwordProblem("password", b.Password)...)
	return append(found, b.Details.Problems()...)
}
