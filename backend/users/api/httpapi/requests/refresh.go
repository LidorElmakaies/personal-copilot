package requests

type Refresh struct {
	RefreshToken *string `json:"refresh_token"`
}

func (b *Refresh) Problems() []string { return missing("refresh_token", b.RefreshToken) }
