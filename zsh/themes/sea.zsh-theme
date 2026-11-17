# sea — mint path on dark backgrounds, deep teal on light ones.
# Color 121 (#87ffaf) and a white branch name wash out on a light background.

_sea_light_background() {
  local bg=${COLORFGBG##*;}
  if [[ -n ${COLORFGBG-} && $bg == <-> ]]; then
    # COLORFGBG is "fg;bg" from the terminal. 7 and 9–15 are light backgrounds.
    (( bg == 7 || bg >= 9 ))
    return
  fi
  [[ $OSTYPE == darwin* ]] || return 1
  # Unset AppleInterfaceStyle means macOS light mode (the key exists only for Dark).
  ! defaults read -g AppleInterfaceStyle &>/dev/null
}

_sea_refresh_colors() {
  local now=${EPOCHSECONDS:-0}
  if (( now - ${_sea_color_checked:-0} < 10 && ${+_sea_mode} )); then
    return
  fi
  typeset -g _sea_color_checked=$now

  if _sea_light_background; then
    # 23 = #005f5f, readable on white and light gray.
    typeset -g _sea_mode=light
    PROMPT='%F{23}%~%f$ '
    ZSH_THEME_GIT_PROMPT_PREFIX='%F{black}'
  else
    typeset -g _sea_mode=dark
    PROMPT='%F{121}%~%f$ '
    ZSH_THEME_GIT_PROMPT_PREFIX='%F{white}'
  fi
}

ZSH_THEME_GIT_PROMPT_SUFFIX="%f"
ZSH_THEME_GIT_PROMPT_DIRTY=""
ZSH_THEME_GIT_PROMPT_CLEAN=""

ZSH_THEME_GIT_PROMPT_ADDED="%{$fg[green]%} ✚"
ZSH_THEME_GIT_PROMPT_MODIFIED="%{$fg[blue]%} ✹"
ZSH_THEME_GIT_PROMPT_DELETED="%{$fg[red]%} ✖"
ZSH_THEME_GIT_PROMPT_RENAMED="%{$fg[magenta]%} ➜"
ZSH_THEME_GIT_PROMPT_UNMERGED="%{$fg[yellow]%} ═"
ZSH_THEME_GIT_PROMPT_UNTRACKED="%{$fg[cyan]%} ✭"

# Command substitutions stay in RPROMPT itself so prompt_subst runs them.
# A value nested inside another parameter is expanded only once and would show literally.
RPROMPT='%(?..%F{red}%? ↵%f) $(git_prompt_status)%{$reset_color%}$(git_prompt_info)%{$reset_color%}'

setopt prompt_subst
_sea_refresh_colors

if (( ! ${+_sea_hooked} )); then
  typeset -g _sea_hooked=1
  autoload -Uz add-zsh-hook
  add-zsh-hook precmd _sea_refresh_colors
fi
