
export const getTokens = ({ productStr }: { productStr: string }) => {
    const tokens = productStr.toLowerCase().split(/[^a-z0-9]+/)
    const formatterTokens = tokens.map(token => {
        if (token.endsWith('s')) {
            return token.substring(0, token.length - 1)
        }
        return token
    }).filter(Boolean)
    return formatterTokens

} 